/**
 * Composes the video pipeline for one recording from browser primitives: tile compositor, frame
 * clock, audio tap, byte batcher and the WebCodecs/Mediabunny encoder. The page session only sees
 * the `Encoder` plus a few knobs for the overlay and adaptive downgrades.
 */
import { type AudioTap, type AudioTapDeps, createAudioTap } from '@/lib/page/create-audio-tap';
import { type ByteBatcher, createByteBatcher } from '@/lib/page/create-byte-batcher';
import type { EncodedChunk, Encoder } from '@/lib/page/create-media-recorder-encoder';
import { createWebCodecsEncoder } from '@/lib/page/create-webcodecs-encoder';
import type { ChunkPayload } from '@/lib/types';
import { computeFrameSignature } from '@/lib/video/compute-frame-signature';
import { createFrameClock, type FrameClock } from '@/lib/video/create-frame-clock';
import { createFrameSignals } from '@/lib/video/create-frame-signals';
import {
  createFrameStats,
  type FrameStatsSnapshot,
  type RecentLoad,
} from '@/lib/video/create-frame-stats';
import {
  createTileCompositor,
  type FoundTiles,
  type SourceSnapshot,
} from '@/lib/video/create-tile-compositor';
import type { VideoEncoderClaim } from '@/lib/video/create-watched-video-encoder';
import { drawCompositeFrame } from '@/lib/video/draw-composite-frame';
import { layoutTiles } from '@/lib/video/layout-tiles';
import type { VideoPlan } from '@/lib/video/pick-video-plan';
import { wakeOnAudioClock } from '@/lib/video/wake-on-audio-clock';

export interface VideoRecorderDeps {
  win: Window & typeof globalThis;
  plan: VideoPlan;
  /** The mixer's context: the audio tap reads the mixed stream through it. */
  context: AudioContext;
  /** The call's tiles and the window they are in (`findCallTiles`), read on every frame. */
  findTiles: () => FoundTiles;
  onChunk: (chunk: EncodedChunk) => void;
  onError: (error: Error) => void;
  onLog?: (message: string) => void;
  /**
   * What the audio tap takes from the browser (`createAudioTap`): where else it may load its
   * worklet's module, through what, and what a ScriptProcessor's `playbackTime` says.
   */
  tap?: Pick<AudioTapDeps, 'moduleFile' | 'addModule' | 'processorTime'>;
  /** How the recorder hands its chunks over (`ChunkPayload`); Blobs by default. */
  payload?: ChunkPayload;
  /** The colour space the browser converts a canvas frame with (`Platform.canvasColour`). */
  canvasColour?: VideoColorSpaceInit;
  /**
   * Whether the frames also wake on the context's audio clock, where the browser wakes a hidden
   * page's timers once a second even while the recording's audio runs
   * (`Platform.throttlesHiddenTimers`).
   */
  wakeOnAudioClock?: boolean;
  /**
   * Gives the video track to the page's own encoder (`registerWatchedVideoEncoder`), which
   * replaces a browser encoder that stops answering, with the configuration Mediabunny chose and
   * what the encoder borrows of the recording: its clock and its Diagnostics.
   */
  claimVideoEncoder?: (config: VideoEncoderConfig, claim: VideoEncoderClaim) => void;
}

export interface VideoRecorder {
  encoder: Encoder;
  tileCount(): number;
  /**
   * Whether the audio tap has handed the encoder a buffer: the browser runs the recording's audio.
   * Until then the file has no sound, and the muxer holds every video packet, since it writes a
   * track only once each has a sample.
   */
  audioStarted(): boolean;
  /** What the pipeline has cost so far (counters, sums, percentiles). */
  stats(): FrameStatsSnapshot;
  /** The pipeline's load over the last `windowMs`. */
  recentLoad(windowMs: number): RecentLoad;
  fps(): number;
  setFps(fps: number): void;
  dispose(): void;
}

/**
 * A frame is encoded at least this often even when nothing changed: Mediabunny's muxer holds the
 * audio until the next video frame, so this bounds what a crash can lose (plus one chunk), and it
 * redraws every tile in case a frame signal was missed.
 */
const HEARTBEAT_MS = 1_000;
const MAX_CHUNK_BYTES = 1024 * 1024;

/** One snapshot of a canvas source for a frame; null when it cannot be taken. */
async function snapshotCanvas(
  win: Window & typeof globalThis,
  source: HTMLCanvasElement,
): Promise<SourceSnapshot | null> {
  try {
    const bitmap = await win.createImageBitmap(source);
    return { image: bitmap, close: () => bitmap.close() };
  } catch {
    // A canvas without pixels yet (0x0) cannot be snapshotted; draw it directly.
    return null;
  }
}

/** The audio tap on the mixer's context, with the page's worklet and its module sources. */
function createPageAudioTap(
  deps: VideoRecorderDeps,
  stream: MediaStream,
  onSamples: AudioTapDeps['onSamples'],
): AudioTap {
  const { win } = deps;
  return createAudioTap({
    context: deps.context,
    stream,
    onSamples,
    // Undefined at runtime where worklets are unavailable; the tap then uses its fallback.
    AudioWorkletNode: win.AudioWorkletNode,
    createObjectURL: (blob) => win.URL.createObjectURL(blob),
    revokeObjectURL: (url) => win.URL.revokeObjectURL(url),
    ...deps.tap,
    setTimeout: (handler, ms) => win.setTimeout(handler, ms),
    clearTimeout: (id) => win.clearTimeout(id),
  });
}

/** Cuts the file's bytes into chunks of at most 1 MiB, on the page's timers. */
function createPageBatcher(
  deps: VideoRecorderDeps,
  now: () => number,
  { maxMs, mimeType }: { maxMs: number; mimeType: string },
  onChunk: (chunk: EncodedChunk) => void,
): ByteBatcher {
  const { win } = deps;
  return createByteBatcher({
    maxBytes: MAX_CHUNK_BYTES,
    maxMs,
    mimeType,
    ...(deps.payload ? { payload: deps.payload } : {}),
    setTimeout: (handler, ms) => win.setTimeout(handler, ms),
    clearTimeout: (id) => win.clearTimeout(id),
    now,
    onChunk,
  });
}

/**
 * Calls `handler` every `ms` on the page's timers, and also on the audio graph's clock where the
 * browser slows a hidden page's timers down (`wakeOnAudioClock`); returns what stops both.
 */
function everyOnPageClocks(deps: VideoRecorderDeps, ms: number, handler: () => void): () => void {
  const { win } = deps;
  const id = win.setInterval(handler, ms);
  const stopWakes = deps.wakeOnAudioClock ? wakeOnAudioClock(deps.context, ms, handler) : null;
  return () => {
    win.clearInterval(id);
    stopWakes?.();
  };
}

/** The claim of the page's own video encoder, bound to this recording; none without one. */
function claimOf(
  deps: VideoRecorderDeps,
  now: () => number,
): { claimVideoEncoder: (config: VideoEncoderConfig) => void } | Record<string, never> {
  const claim = deps.claimVideoEncoder;
  if (!claim) return {};
  return {
    claimVideoEncoder: (config) =>
      claim(config, {
        every: (ms, handler) => everyOnPageClocks(deps, ms, handler),
        now,
        onLog: (message) => deps.onLog?.(message),
      }),
  };
}

export function createVideoRecorder(deps: VideoRecorderDeps): VideoRecorder {
  const { win, plan } = deps;
  const now = () => win.performance.now();
  const signals = createFrameSignals({
    requestAnimationFrame: (callback) => win.requestAnimationFrame(callback),
    now,
    document: win.document,
  });
  const compositor = createTileCompositor({
    createCanvas: () => win.document.createElement('canvas'),
    size: { width: plan.width, height: plan.height },
    labels: plan.labels,
    findTiles: deps.findTiles,
    layout: layoutTiles,
    signature: computeFrameSignature,
    draw: drawCompositeFrame,
    snapshot: (source) => snapshotCanvas(win, source),
    frameKeys: () => signals.keys(),
    now,
    ...(deps.onLog ? { onLog: deps.onLog } : {}),
  });
  const stats = createFrameStats();
  let clock: FrameClock | null = null;
  let heard = false;
  const encoder = createWebCodecsEncoder({
    ...(deps.canvasColour ? { canvasColour: deps.canvasColour } : {}),
    plan,
    compositor,
    stats,
    createClock: (onTick) => {
      clock = createFrameClock({
        fps: plan.fps,
        heartbeatMs: HEARTBEAT_MS,
        setInterval: (handler, ms) => win.setInterval(handler, ms),
        clearInterval: (id) => win.clearInterval(id),
        now,
        onTick,
        onError: deps.onError,
        onBusy: (at) => stats.busy(at),
        ...(deps.wakeOnAudioClock
          ? {
              wakes: (periodMs: number, handler: () => void) =>
                wakeOnAudioClock(deps.context, periodMs, handler),
            }
          : {}),
      });
      return clock;
    },
    createAudioTap: (stream, onSamples) =>
      createPageAudioTap(deps, stream, (samples) => {
        heard = true;
        onSamples(samples);
      }),
    createBatcher: (options, onChunk) => createPageBatcher(deps, now, options, onChunk),
    now,
    onChunk: deps.onChunk,
    onError: deps.onError,
    ...(deps.onLog ? { onLog: deps.onLog } : {}),
    ...claimOf(deps, now),
  });
  return {
    encoder,
    tileCount: () => compositor.tileCount(),
    audioStarted: () => heard,
    stats: () => stats.snapshot(),
    recentLoad: (windowMs) => stats.recent(now(), windowMs),
    fps: () => clock?.fps() ?? plan.fps,
    setFps: (fps) => clock?.setFps(fps),
    dispose: () => compositor.dispose(),
  };
}
