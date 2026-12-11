/**
 * Encoder abstraction over MediaRecorder (Opus in WebM). A WebCodecs + Mediabunny encoder can
 * later implement the same interface for seekable, streaming output.
 */

import { createAudioFileClock } from '@/lib/page/create-audio-file-clock';
import { pickMimeType } from '@/lib/page/pick-mime-type';
import type { ChunkData, ChunkPayload } from '@/lib/types';

export type EncodedChunk = { seq: number; timestampMs: number } & ChunkData;

export interface EncoderOptions {
  audioBitsPerSecond: number;
  timesliceMs: number;
}

export interface Encoder {
  mimeType(): string;
  state(): RecordingState;
  start(stream: MediaStream, options: EncoderOptions): void;
  pause(): void;
  resume(): void;
  /** Resolves after the final chunk has been emitted through `onChunk`. */
  stop(): Promise<void>;
  /** Forces a chunk boundary now (used before pagehide so as little as possible is lost). */
  flush(): void;
  /**
   * Where the recording is in its file now, in milliseconds: what a player shows at this moment of
   * the meeting. Paused spans are not in the file, so it stands still while paused; it never goes
   * back, is 0 before `start()` and stays where it was when `stop()` was called. Chunk timestamps
   * are wall time and cannot say this.
   */
  mediaTimeMs(): number;
}

export interface MediaRecorderEncoderDeps {
  MediaRecorder: typeof MediaRecorder;
  now: () => number;
  /** The clock of the audio graph the recorder is fed from, in seconds (the mixer's context). */
  audioClock: () => number;
  /**
   * A chunk's bytes as the recorder's Blob (the default) or read into a `Uint8Array`
   * (`ChunkPayload`): read in the order the recorder gave them, and `stop` waits for the last.
   * Bytes that could not be read or handed over end what the recording hands over: the chunks
   * concatenate into the file, and a missing one would leave a hole in it, or a file without its
   * header when it is the first. `onError` hears of it once, and the session restarts the
   * recording.
   */
  payload?: ChunkPayload;
  onChunk: (chunk: EncodedChunk) => void;
  onError: (error: Error) => void;
}

const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

export function createMediaRecorderEncoder(deps: MediaRecorderEncoderDeps): Encoder {
  const preferred = pickMimeType((t) => deps.MediaRecorder.isTypeSupported(t));
  let recorder: MediaRecorder | null = null;
  let seq = 0;
  let startedAt = 0;
  let stopped: Promise<void> | null = null;
  /** The chunks still being read into bytes, in order (`payload: 'bytes'`). */
  let reading: Promise<void> = Promise.resolve();
  /** A chunk's bytes could not be read or handed over: nothing after it is (`payload: 'bytes'`). */
  let broken = false;
  const clock = createAudioFileClock(deps.audioClock);

  return {
    mimeType: () => recorder?.mimeType || preferred,
    state: () => recorder?.state ?? 'inactive',
    start(stream, options) {
      if (recorder) throw new Error('encoder already started');
      const recorderOptions: MediaRecorderOptions = {
        audioBitsPerSecond: options.audioBitsPerSecond,
      };
      if (preferred) recorderOptions.mimeType = preferred;
      const instance = new deps.MediaRecorder(stream, recorderOptions);
      recorder = instance;
      seq = 0;
      startedAt = deps.now();
      instance.addEventListener('dataavailable', (event) => {
        if (event.data.size === 0) return;
        const header = { seq: seq++, timestampMs: Math.round(deps.now() - startedAt) };
        if (deps.payload !== 'bytes') {
          deps.onChunk({ ...header, blob: event.data });
          return;
        }
        const blob = event.data;
        reading = reading
          .then(async () => {
            if (broken) return;
            const bytes = new Uint8Array(await blob.arrayBuffer());
            deps.onChunk({ ...header, bytes });
          })
          .catch((error: unknown) => {
            broken = true;
            deps.onError(asError(error));
          });
      });
      instance.addEventListener('error', (event) => {
        const error: unknown = 'error' in event ? event.error : undefined;
        deps.onError(asError(error ?? 'MediaRecorder error'));
      });
      instance.start(options.timesliceMs);
      clock.start();
    },
    pause() {
      if (recorder?.state !== 'recording') return;
      recorder.pause();
      clock.pause();
    },
    resume() {
      if (recorder?.state !== 'paused') return;
      recorder.resume();
      clock.resume();
    },
    stop() {
      const instance = recorder;
      if (!instance) return Promise.resolve();
      clock.stop();
      // The recorder's last data comes before its stop, so the chunks read by then include it.
      stopped ??= new Promise<void>((resolve) => {
        instance.addEventListener('stop', () => resolve(), { once: true });
        if (instance.state === 'inactive') resolve();
        else instance.stop();
      }).then(() => reading);
      return stopped;
    },
    flush() {
      if (recorder?.state === 'recording') recorder.requestData();
    },
    mediaTimeMs: () => clock.mediaTimeMs(),
  };
}
