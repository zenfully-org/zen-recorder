/**
 * The video encoder of a recording's file: the browser's `VideoEncoder`, replaced by a new one
 * when it stops handing frames out, so the track goes on in the same file.
 *
 * When Chrome's GPU process crashes (after a graphics driver update or reset, for one), the
 * encoder keeps the frames of the composite canvas it was handed around the crash, never outputs
 * one again and never reports an error: its queue only grows, and a flush never settles. The
 * frames it holds were handed over before the page could know (the canvas hears `contextlost`
 * seconds later), so nothing the recorder does upstream prevents it. Everything waited on that
 * encoder: the video stopped, the muxer held the audio for video that never came, and Stop waited
 * for good on the flush. So a watch looks once a second: an encoder that holds frames, or owes a
 * flush, and has handed out none for three looks in a row and 3 s is closed (its frames are lost)
 * and a new one, configured alike, takes the next frame as a key frame. A busy encoder still hands
 * frames out, and a page that stood still (a freeze) counts as one look. The fourth encoder that
 * stops answering is not replaced: the error goes out, and the recording goes on without video.
 */
import type { EncodedPacket, VideoSample } from 'mediabunny';
import {
  type BrowserVideoEncoder,
  type BrowserVideoEncoderCallbacks,
  type OpenedVideoEncoder,
  openBrowserVideoEncoder,
} from '@/lib/video/open-browser-video-encoder';
import { type EncoderClock, watchEncoder } from '@/lib/video/watch-encoder';

/** What a recording lends the encoder of its video track: its clock and its Diagnostics. */
export interface VideoEncoderClaim extends EncoderClock {
  /** Informational lines for the diagnostics log. */
  onLog: (message: string) => void;
}

export interface WatchedVideoEncoderDeps<Frame extends { close(): void }>
  extends VideoEncoderClaim {
  /** The configuration Mediabunny chose; every encoder made gets it. */
  config: VideoEncoderConfig;
  createEncoder: (callbacks: BrowserVideoEncoderCallbacks) => BrowserVideoEncoder<Frame>;
  /** The browser frame of a sample (`VideoSample.toVideoFrame`), closed once handed over. */
  toFrame: (sample: VideoSample) => Frame;
  /** Where the encoded frames go: the file's video track. */
  onPacket: (packet: EncodedPacket, meta: EncodedVideoChunkMetadata | undefined) => void;
  /** An error the encoder reports, or the watch's giving up. */
  onError: (error: unknown) => void;
}

export interface WatchedVideoEncoder {
  /**
   * Hands a frame over; waits while the encoder holds four. Never rejects: an error goes to
   * `onError`, and later frames are dropped (Mediabunny skips every later call after a rejection,
   * its `close` included).
   */
  encode(sample: VideoSample, options: VideoEncoderEncodeOptions): Promise<void>;
  /** Settles once every frame was handed out, or the encoder that held them was replaced. */
  flush(): Promise<void>;
  close(): void;
}

/** Encoders replaced in one recording before the watch gives up. */
const MAX_REPLACEMENTS = 3;
/** Frames the encoder may hold before `encode` waits, as Mediabunny's own wrapper does. */
const MAX_HELD = 4;
const RECLAIMED = 'the browser reclaimed the idle video encoder: a new one takes the next frame';
const replaced = (quietMs: number, held: number): string =>
  `the video encoder handed out no frame for ${Math.round(quietMs / 1000)} s while it held ${held}: went on with a new one`;
const gaveUp = (): Error =>
  new Error(
    `the video encoder stopped handing out frames ${MAX_REPLACEMENTS + 1} times; no new one`,
  );

/**
 * Chrome closes the codec of a page in the background that has not used it for a while, with
 * this error; a new one takes the next frame, as Mediabunny's own wrapper does.
 */
const isReclaimed = (error: unknown): boolean =>
  error instanceof DOMException &&
  error.name === 'QuotaExceededError' &&
  /reclaimed/i.test(error.message);

/** Frames waiting for room in the encoder, and flushes waiting for their end. */
function createWaiters() {
  const forRoom = new Set<() => void>();
  const forFlush = new Set<() => void>();
  const settle = (waiting: Set<() => void>): void => {
    for (const resolve of waiting) resolve();
    waiting.clear();
  };
  return {
    untilRoom: () => new Promise<void>((resolve) => forRoom.add(resolve)),
    untilFlushed: (flushed: Promise<void>) =>
      new Promise<void>((resolve) => {
        const done = (): void => {
          forFlush.delete(done);
          resolve();
        };
        forFlush.add(done);
        void flushed.then(done);
      }),
    /** Whether a flush waits for its end. */
    flushing: () => forFlush.size > 0,
    room: () => settle(forRoom),
    /** Nobody waits on an encoder that was replaced, reclaimed or given up on. */
    releaseAll: () => {
      settle(forRoom);
      settle(forFlush);
    },
  };
}

/** Hands `frame` to `encoder` and closes it: the encoder keeps a copy. */
function handOver<Frame extends { close(): void }>(
  encoder: BrowserVideoEncoder<Frame>,
  frame: Frame,
  options: VideoEncoderEncodeOptions,
): void {
  try {
    encoder.encode(frame, options);
  } finally {
    frame.close();
  }
}

export function createWatchedVideoEncoder<Frame extends { close(): void }>(
  deps: WatchedVideoEncoderDeps<Frame>,
): WatchedVideoEncoder {
  let replacements = 0;
  let keyFrameNext = false;
  let reclaimed = false;
  let failed = false;
  const waiters = createWaiters();
  const open = (): OpenedVideoEncoder<Frame> =>
    openBrowserVideoEncoder({
      ...deps,
      onError: (error) => (isReclaimed(error) ? reclaim() : fail(error)),
      onDequeue: waiters.room,
    });
  let current = open();

  function fail(error: unknown): void {
    failed = true;
    stopWatch();
    current.retire();
    waiters.releaseAll();
    deps.onError(error);
  }

  function reclaim(): void {
    reclaimed = true;
    current.retire();
    waiters.releaseAll();
    deps.onLog(RECLAIMED);
  }

  /** A new encoder, configured alike, whose first frame is a key frame. */
  function renew(): void {
    reclaimed = false;
    try {
      current = open();
    } catch (error) {
      fail(error);
      return;
    }
    keyFrameNext = true;
    waiters.releaseAll();
  }

  const stopWatch = watchEncoder({
    every: deps.every,
    now: deps.now,
    waits: () => current.encoder.encodeQueueSize > 0 || waiters.flushing(),
    handedOut: () => current.handedOut(),
    onQuiet: (quietMs) => {
      const held = current.encoder.encodeQueueSize;
      current.retire();
      if (replacements === MAX_REPLACEMENTS) return fail(gaveUp());
      replacements += 1;
      deps.onLog(replaced(quietMs, held));
      renew();
    },
  });

  return {
    async encode(sample, options) {
      if (reclaimed) renew();
      if (failed) return;
      try {
        const keyFrame = keyFrameNext || options.keyFrame === true;
        keyFrameNext = false;
        handOver(current.encoder, deps.toFrame(sample), { ...options, keyFrame });
      } catch (error) {
        return fail(error);
      }
      if (current.encoder.encodeQueueSize >= MAX_HELD) await waiters.untilRoom();
    },
    async flush() {
      if (failed || reclaimed) return;
      await waiters.untilFlushed(current.flush());
    },
    close() {
      stopWatch();
      current.retire();
    },
  };
}
