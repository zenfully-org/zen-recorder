/**
 * Stand-ins for the browser's `VideoEncoder`, as `createWatchedVideoEncoder` makes them: each one
 * keeps the frames it is given until the test lets it answer, as a real encoder holds them while
 * it encodes, or for good, as Chrome's did once its GPU process crashed. Every encoder made is
 * kept, in order, so a test can drive the one that replaced another.
 */
import type {
  BrowserVideoEncoder,
  BrowserVideoEncoderCallbacks,
  EncodedFrame,
} from '@/lib/video/open-browser-video-encoder';

/** A frame as the tests hand one over: its time (µs) and whether it was closed. */
export interface FakeFrame {
  readonly timestamp: number;
  closed: boolean;
  close(): void;
}

export interface FakeVideoEncoder extends BrowserVideoEncoder<FakeFrame> {
  readonly config: VideoEncoderConfig | null;
  /** The frames given and not answered yet, oldest first, with the options they came with. */
  readonly waiting: { frame: FakeFrame; options: VideoEncoderEncodeOptions }[];
  /** Answers the oldest frame: its chunk with `meta`, then a `dequeue`. */
  answer(meta?: EncodedVideoChunkMetadata): void;
  /** Answers every frame held, then settles the flushes asked meanwhile. */
  answerAll(): void;
  /** Closes the encoder with `error`, as the browser does on a failure or a reclaimed codec. */
  fail(error: unknown): void;
  /** Rejects every flush asked so far with `error`. */
  failFlushes(error: unknown): void;
  /** Hands out a chunk whose time no frame had, and without a duration. */
  answerStray(timestampUs: number): void;
}

export interface FakeVideoEncoders {
  /** What the watched encoder calls to make one (`WatchedVideoEncoderDeps.createEncoder`). */
  create(callbacks: BrowserVideoEncoderCallbacks): FakeVideoEncoder;
  /** Every encoder made, oldest first. */
  readonly made: FakeVideoEncoder[];
  /** When set, the next encoder made throws it from `configure`. */
  failNextConfigure: unknown;
}

/** A chunk of the frame at `timestampUs`: three bytes, a key frame when asked for one. */
function chunkOf(
  timestampUs: number,
  type: EncodedVideoChunkType,
  durationUs: number | null,
): EncodedFrame {
  return {
    type,
    timestamp: timestampUs,
    duration: durationUs,
    byteLength: 3,
    copyTo: (destination) => destination.set([1, 2, 3]),
  };
}

const FRAME_US = 66_667;

export function createFakeVideoEncoders(): FakeVideoEncoders {
  const encoders: FakeVideoEncoders = {
    made: [],
    failNextConfigure: null,
    create(callbacks) {
      const dequeueListeners = new Set<() => void>();
      const flushes: { resolve: () => void; reject: (error: unknown) => void }[] = [];
      let state: CodecState = 'unconfigured';
      let configured: VideoEncoderConfig | null = null;
      const encoder: FakeVideoEncoder = {
        get config() {
          return configured;
        },
        waiting: [],
        get encodeQueueSize() {
          return encoder.waiting.length;
        },
        get state() {
          return state;
        },
        configure(config) {
          if (encoders.failNextConfigure !== null) {
            const error = encoders.failNextConfigure;
            encoders.failNextConfigure = null;
            throw error;
          }
          configured = config;
          state = 'configured';
        },
        encode(frame, options) {
          if (state !== 'configured') throw new Error(`encode on a ${state} encoder`);
          encoder.waiting.push({ frame, options });
        },
        flush() {
          return new Promise<void>((resolve, reject) => flushes.push({ resolve, reject }));
        },
        close() {
          if (state === 'closed') throw new Error('close on a closed encoder');
          state = 'closed';
        },
        addEventListener(_type, listener) {
          dequeueListeners.add(listener);
        },
        answer(meta) {
          const next = encoder.waiting.shift();
          if (!next) throw new Error('no frame to answer');
          const type = next.options.keyFrame ? 'key' : 'delta';
          callbacks.output(chunkOf(next.frame.timestamp, type, FRAME_US), meta);
          for (const listener of dequeueListeners) listener();
        },
        answerAll() {
          while (encoder.waiting.length > 0) encoder.answer();
          for (const flush of flushes.splice(0)) flush.resolve();
        },
        fail(error) {
          // The browser closes the codec, drops what it held, then calls the error callback.
          state = 'closed';
          encoder.waiting.length = 0;
          callbacks.error(error);
        },
        failFlushes(error) {
          for (const flush of flushes.splice(0)) flush.reject(error);
        },
        answerStray(timestampUs) {
          callbacks.output(chunkOf(timestampUs, 'delta', null));
        },
      };
      encoders.made.push(encoder);
      return encoder;
    },
  };
  return encoders;
}
