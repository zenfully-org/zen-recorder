/**
 * The page session's media factories: its audio encoder, its mixer and its video recorder, each
 * the one the session was given or the built-in one. The built-in ones take the platform's
 * options (`getPlatform`): how the encoders hand their chunks over, and the mixer's sinks.
 */

import type { ChunkPayload } from '@/lib/types';
import type { FoundTiles } from '@/lib/video/create-tile-compositor';
import type { VideoPlan } from '@/lib/video/pick-video-plan';
import {
  createMediaRecorderEncoder,
  type EncodedChunk,
  type Encoder,
} from './create-media-recorder-encoder';
import { createMixer, type Mixer, type MixerSink } from './create-mixer';
import { createVideoRecorder, type VideoRecorder } from './create-video-recorder';
import type { AudioOutput } from './mixer-context-options';

export interface EncoderCallbacks {
  onChunk: (chunk: EncodedChunk) => void;
  onError: (error: Error) => void;
}

/** What the audio-only encoder needs besides its callbacks. */
export interface AudioEncoderInput extends EncoderCallbacks {
  /**
   * The mixer's stream clock (seconds): Gecko stamps the file's audio by the frames the stream
   * carries, silence included while the context is suspended.
   */
  audioClock: () => number;
}

/** What the video recorder needs besides its callbacks. */
export type VideoRecorderInput = EncoderCallbacks & {
  plan: VideoPlan;
  context: AudioContext;
  findTiles: () => FoundTiles;
  onLog?: (message: string) => void;
  payload?: ChunkPayload;
  canvasColour?: VideoColorSpaceInit;
};

export interface MediaFactoryDeps {
  win: Window & typeof globalThis;
  createEncoder?: (input: AudioEncoderInput) => Encoder;
  createMixer?: () => Mixer;
  createVideoRecorder?: (input: VideoRecorderInput) => VideoRecorder;
  /**
   * How the recorders hand their chunks over (`ChunkPayload`): Blobs by default, bytes where the
   * bridge must post them on a port that carries JSON only.
   */
  chunkPayload?: ChunkPayload;
  /** A muted element per mixed track, where the browser needs one (`MixerOptions.createSink`). */
  createSink?: () => MixerSink;
  /** Whether the mixer's context opens an output device (`Platform.audioOutput`). */
  audioOutput?: AudioOutput;
  /** The colour space the browser converts a canvas frame with (`Platform.canvasColour`). */
  canvasColour?: VideoColorSpaceInit;
}

export function createMediaFactories(deps: MediaFactoryDeps) {
  const { win } = deps;
  const payload = deps.chunkPayload ? { payload: deps.chunkPayload } : {};
  const colour = deps.canvasColour ? { canvasColour: deps.canvasColour } : {};
  const makeVideoRecorder =
    deps.createVideoRecorder ??
    ((input: VideoRecorderInput) => createVideoRecorder({ win, ...input }));
  return {
    createEncoder:
      deps.createEncoder ??
      ((input: AudioEncoderInput) =>
        createMediaRecorderEncoder({
          MediaRecorder: win.MediaRecorder,
          now: () => win.performance.now(),
          ...payload,
          ...input,
        })),
    makeMixer:
      deps.createMixer ??
      (() =>
        createMixer(win.document, {
          ...(deps.createSink ? { createSink: deps.createSink } : {}),
          ...(deps.audioOutput ? { output: deps.audioOutput } : {}),
        })),
    makeVideoRecorder: (input: VideoRecorderInput) =>
      makeVideoRecorder({ ...payload, ...colour, ...input }),
  };
}
