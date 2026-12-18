/**
 * Opens one browser `VideoEncoder` for the watched encoder of a recording's video track
 * (`createWatchedVideoEncoder`): makes it, configures it, and hands its chunks on as Mediabunny
 * packets, timed in seconds, until it is retired. A retired encoder was replaced or given up on:
 * it is closed, and whatever it still hands out or reports is dropped, a flush it fails included.
 */
import { EncodedPacket } from 'mediabunny';

/** What the watched encoder uses of the browser's `VideoEncoder`. */
export interface BrowserVideoEncoder<Frame> {
  readonly encodeQueueSize: number;
  readonly state: CodecState;
  configure(config: VideoEncoderConfig): void;
  encode(frame: Frame, options: VideoEncoderEncodeOptions): void;
  flush(): Promise<void>;
  close(): void;
  addEventListener(type: 'dequeue', listener: () => void): void;
}

/** What is read of a chunk the browser's encoder hands out (`EncodedVideoChunk`). */
export interface EncodedFrame {
  readonly type: EncodedVideoChunkType;
  /** Microseconds, like the frame's. */
  readonly timestamp: number;
  readonly duration: number | null;
  readonly byteLength: number;
  copyTo(destination: Uint8Array): void;
}

/** The callbacks of a browser encoder (`VideoEncoderInit`). */
export interface BrowserVideoEncoderCallbacks {
  output(chunk: EncodedFrame, meta?: EncodedVideoChunkMetadata): void;
  error(error: unknown): void;
}

export interface OpenBrowserVideoEncoderDeps<Frame> {
  config: VideoEncoderConfig;
  createEncoder: (callbacks: BrowserVideoEncoderCallbacks) => BrowserVideoEncoder<Frame>;
  onPacket: (packet: EncodedPacket, meta: EncodedVideoChunkMetadata | undefined) => void;
  /** An error the encoder reports, or a flush it fails. */
  onError: (error: unknown) => void;
  /** The encoder handed a frame out: there is room for another. */
  onDequeue: () => void;
}

export interface OpenedVideoEncoder<Frame> {
  readonly encoder: BrowserVideoEncoder<Frame>;
  /** How many frames this encoder has handed out. */
  handedOut(): number;
  /** Settles once the encoder handed out every frame, or failed to (`onError` said so). */
  flush(): Promise<void>;
  /** Closes the encoder, unless the browser did; drops whatever it still hands out or reports. */
  retire(): void;
}

/** A chunk as a packet of the file, in seconds; a chunk without a duration lasts 0. */
function toPacket(chunk: EncodedFrame): EncodedPacket {
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  const duration = (chunk.duration ?? 0) / 1e6;
  return new EncodedPacket(data, chunk.type, chunk.timestamp / 1e6, duration);
}

export function openBrowserVideoEncoder<Frame>(
  deps: OpenBrowserVideoEncoderDeps<Frame>,
): OpenedVideoEncoder<Frame> {
  let live = true;
  let handedOut = 0;
  const encoder = deps.createEncoder({
    output: (chunk, meta) => {
      if (!live) return;
      handedOut += 1;
      deps.onPacket(toPacket(chunk), meta);
    },
    error: (error) => {
      if (live) deps.onError(error);
    },
  });
  encoder.addEventListener('dequeue', () => {
    if (live) deps.onDequeue();
  });
  encoder.configure(deps.config);
  return {
    encoder,
    handedOut: () => handedOut,
    flush: () =>
      encoder.flush().catch((error: unknown) => {
        if (live) deps.onError(error);
      }),
    retire: () => {
      live = false;
      if (encoder.state !== 'closed') encoder.close();
    },
  };
}
