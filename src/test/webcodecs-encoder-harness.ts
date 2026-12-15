/**
 * A WebCodecs encoder (`createWebCodecsEncoder`) for its tests: a real tile compositor, frame
 * clock and byte batcher on fake timers, the fake audio graph's ScriptProcessor or AudioWorklet
 * tap, Mediabunny with fake encoders, and the helpers the tests drive it with (feed the graph,
 * hand a buffer over, read the saved file back).
 */
import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
import { vi } from 'vitest';
import { createAudioTap } from '@/lib/page/create-audio-tap';
import { createByteBatcher } from '@/lib/page/create-byte-batcher';
import type { EncodedChunk } from '@/lib/page/create-media-recorder-encoder';
import { createWebCodecsEncoder } from '@/lib/page/create-webcodecs-encoder';
import { chunkBlob } from '@/lib/protocol/chunk-blob';
import { createFrameClock } from '@/lib/video/create-frame-clock';
import { createFrameStats } from '@/lib/video/create-frame-stats';
import { createTileCompositor, type TileCompositor } from '@/lib/video/create-tile-compositor';
import type { VideoPlan } from '@/lib/video/pick-video-plan';
import {
  createFakeAudioContext,
  type FakeAudioContext,
} from '@/test/fakes/create-fake-audio-context';
import { createFakeCanvas } from '@/test/fakes/create-fake-canvas';
import { createFakeOffscreenCanvas } from '@/test/fakes/create-fake-offscreen-canvas';
import { registerFakeMediabunnyEncoders } from '@/test/fakes/register-fake-mediabunny-encoders';

export const plan: VideoPlan = {
  codec: 'vp9',
  width: 320,
  height: 180,
  fps: 10,
  bitsPerSecond: 500_000,
  labels: false,
};
export const fakes = registerFakeMediabunnyEncoders();

export function setup(
  options: {
    plan?: VideoPlan;
    drawEvery?: boolean;
    writeFails?: boolean;
    withLog?: boolean;
    /** What the compositor reports: time spent waiting for snapshots, and frozen by them. */
    reported?: { snapshotWaitMs?: number; frozenMs?: number };
    maxPendingAudioSeconds?: number;
    /** Capture through the AudioWorklet (its real processor) instead of the ScriptProcessor. */
    worklet?: boolean;
    /** How long each drawn frame takes to draw, in draw order (ms); 0 past the end. */
    drawMs?: readonly number[];
    /** The colour space the browser converts a canvas frame with. */
    canvasColour?: VideoColorSpaceInit;
  } = {},
) {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  vi.stubGlobal('OffscreenCanvas', createFakeOffscreenCanvas());
  fakes.reset();
  const canvas = createFakeCanvas();
  let frame = 0;
  const real = createTileCompositor({
    createCanvas: () => canvas.canvas,
    size: { width: plan.width, height: plan.height },
    labels: false,
    findTiles: () => ({ tiles: [], viewport: { width: 100, height: 100 } }),
    layout: () => [],
    // A changing signature makes every tick draw; a constant one only draws on heartbeat.
    signature: () => (options.drawEvery === false ? 'static' : `f${frame++}`),
    draw: () => undefined,
    snapshot: async () => null,
    frameKeys: () => (tile) => tile.frameKey,
    now: () => Date.now(),
  });
  let draws = 0;
  const compositor: TileCompositor = {
    ...real,
    drawFrame: async (draw) => {
      const drawn = await real.drawFrame(draw);
      const ms = options.drawMs?.[draws++] ?? 0;
      if (ms > 0) await new Promise((resolve) => window.setTimeout(resolve, ms));
      return { ...drawn, ...options.reported };
    },
  };
  const context = createFakeAudioContext({ worklet: options.worklet ?? false });
  const chunks: EncodedChunk[] = [];
  const errors: Error[] = [];
  const logs: string[] = [];
  const stats = createFrameStats();
  const encoder = createWebCodecsEncoder({
    ...(options.canvasColour ? { canvasColour: options.canvasColour } : {}),
    plan: options.plan ?? plan,
    compositor,
    stats,
    createClock: (onTick) =>
      createFrameClock({
        fps: plan.fps,
        heartbeatMs: 2000,
        setInterval: (handler, ms) => window.setInterval(handler, ms),
        clearInterval: (id) => window.clearInterval(id),
        now: () => Date.now(),
        onTick,
        onError: (e) => errors.push(e),
      }),
    createAudioTap: (stream, onSamples) =>
      createAudioTap({
        context,
        stream,
        onSamples,
        ...(options.worklet
          ? {
              AudioWorkletNode: context.AudioWorkletNode,
              createObjectURL: (blob: Blob) => context.createObjectURL(blob),
            }
          : {}),
        setTimeout: (handler, ms) => window.setTimeout(handler, ms),
        clearTimeout: (id) => window.clearTimeout(id),
      }),
    createBatcher: ({ maxMs, mimeType }, onChunk) =>
      options.writeFails
        ? {
            write: () => {
              throw new Error('disk full');
            },
            flush: () => undefined,
            close: () => undefined,
            bufferedBytes: () => 0,
          }
        : createByteBatcher({
            maxBytes: 64 * 1024,
            maxMs,
            mimeType,
            setTimeout: (handler, ms) => window.setTimeout(handler, ms),
            clearTimeout: (id) => window.clearTimeout(id),
            now: () => Date.now(),
            onChunk,
          }),
    now: () => Date.now(),
    onChunk: (c) => chunks.push(c),
    onError: (e) => errors.push(e),
    ...(options.withLog === false ? {} : { onLog: (m) => logs.push(m) }),
    ...(options.maxPendingAudioSeconds === undefined
      ? {}
      : { maxPendingAudioSeconds: options.maxPendingAudioSeconds }),
  });
  const audio = context.processors;
  // Feed 100 ms of audio per 100 ms of virtual time while running.
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t += 100) {
      audio[0]?.emitAudio(new Float32Array(4800));
      await vi.advanceTimersByTimeAsync(100);
    }
  };
  /** Stops, letting the drain give up on a tap that receives nothing more (as Firefox would). */
  const stop = async () => {
    const stopped = encoder.stop();
    await vi.advanceTimersByTimeAsync(1000);
    await stopped;
  };
  return {
    encoder,
    chunks,
    errors,
    logs,
    run,
    stop,
    compositor,
    stats,
    context,
  };
}

/** Feeds `seconds` of audio holding `value` through the worklet, 100 ms per 100 ms of time. */
export async function render(context: FakeAudioContext, seconds: number, value: number) {
  for (let t = 0; t < seconds * 10; t++) {
    context.workletNodes[0]?.render(new Float32Array(4800).fill(value));
    await vi.advanceTimersByTimeAsync(100);
  }
}

/**
 * The graph hands the ScriptProcessor a 100 ms buffer of `[value, ms]` runs once it has captured
 * its last frame, `waitMs` from now, as Gecko does.
 */
export async function handOver(
  context: FakeAudioContext,
  waitMs: number,
  ...runs: [number, number][]
) {
  await vi.advanceTimersByTimeAsync(waitMs);
  const data = runs.flatMap(([value, ms]) => Array<number>(ms * 48).fill(value));
  context.processors[0]?.emitAudio(Float32Array.from(data));
}

export async function parse(chunks: EncodedChunk[]) {
  const blob = new Blob(
    chunks.map((c) => chunkBlob(c)),
    { type: 'video/webm' },
  );
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const tracks = await input.getTracks();
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    return {
      bytes: blob.size,
      tracks: tracks.map((t) => `${t.type}:${t.codec}`),
      duration: await input.computeDuration(),
      video: video
        ? {
            width: video.codedWidth,
            height: video.codedHeight,
            packets: (await video.computePacketStats()).packetCount,
            colorSpace: await video.getColorSpace(),
          }
        : null,
      audioPackets: audio ? (await audio.computePacketStats()).packetCount : 0,
      audioDuration: audio ? await audio.computeDuration() : 0,
    };
  } finally {
    input.dispose();
  }
}

/** The lines logged about a stop of the audio graph, in order: the readings, then the silence. */
export const stopLines = (logs: string[]): string[] =>
  logs.flatMap((line) => /^audio graph stood still|filled with silence/.exec(line) ?? []);

/**
 * Records 2 s of audio holding 0.25 through the worklet, then makes the page busy: the tap keeps
 * what it captures until the test calls `node.deliver()`.
 */
export async function recordThenGetBusy() {
  const session = setup({ worklet: true });
  session.encoder.start(new MediaStream(), { audioBitsPerSecond: 64_000, timesliceMs: 1000 });
  await vi.advanceTimersByTimeAsync(0);
  await render(session.context, 2, 0.25);
  const node = session.context.workletNodes[0];
  if (!node) throw new Error('no worklet node');
  node.holdMessages = true;
  return { ...session, node };
}
