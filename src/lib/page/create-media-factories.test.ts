import { describe, expect, it, vi } from 'vitest';
import type { VideoPlan } from '@/lib/video/pick-video-plan';
import { createFakeAudioContext } from '@/test/fakes/create-fake-audio-context';
import { createFakeMediaRecorder } from '@/test/fakes/create-fake-media-recorder';
import { createMediaFactories, type VideoRecorderInput } from './create-media-factories';
import type { EncodedChunk, Encoder } from './create-media-recorder-encoder';
import type { Mixer } from './create-mixer';
import type { VideoRecorder } from './create-video-recorder';

/** A double that stands in for a whole object the code only passes on: any use throws. */
const unused = <T extends object>(): T =>
  new Proxy(Object.create(null), {
    get: () => {
      throw new Error('not used here');
    },
  });

/** A page window with only what the built-in encoder reads. */
function pageWindow(MediaRecorder: typeof globalThis.MediaRecorder): Window & typeof globalThis {
  return Object.assign(Object.create(null), { MediaRecorder, performance: { now: () => 0 } });
}

describe('createMediaFactories', () => {
  it('uses the factories it was given, and hands the video recorder the platform payload', () => {
    const encoder = unused<Encoder>();
    const mixer = unused<Mixer>();
    const recorder = unused<VideoRecorder>();
    const createVideoRecorder = vi.fn((_input: VideoRecorderInput) => recorder);
    const factories = createMediaFactories({
      win: pageWindow(createFakeMediaRecorder().Ctor),
      createEncoder: () => encoder,
      createMixer: () => mixer,
      createVideoRecorder,
      chunkPayload: 'bytes',
      canvasColour: { matrix: 'smpte170m' },
    });
    const input: VideoRecorderInput = {
      plan: unused<VideoPlan>(),
      context: unused<AudioContext>(),
      findTiles: () => ({ tiles: [], viewport: { width: 1280, height: 720 } }),
      onChunk: () => undefined,
      onError: () => undefined,
    };

    expect(factories.createEncoder({ ...input, audioClock: () => 0 })).toBe(encoder);
    expect(factories.makeMixer()).toBe(mixer);
    expect(factories.makeVideoRecorder(input)).toBe(recorder);
    const [given] = createVideoRecorder.mock.calls[0] ?? [];
    expect(given?.payload).toBe('bytes');
    expect(given?.canvasColour).toEqual({ matrix: 'smpte170m' });
    expect(given?.plan).toBe(input.plan);
  });

  it.each([
    { output: undefined, extra: {} },
    { output: 'none' as const, extra: { sinkId: { type: 'none' } } },
  ])("makes the mixer on the page's window, output $output", ({ output, extra }) => {
    const audio = createFakeAudioContext();
    const win = Object.assign(Object.create(null), {
      document: { defaultView: { AudioContext: audio.Constructor } },
    });
    createMediaFactories({ win, ...(output ? { audioOutput: output } : {}) }).makeMixer();
    expect(audio.constructedWith).toEqual([
      { sampleRate: 48_000, latencyHint: 'playback', ...extra },
    ]);
  });

  it.each([
    { payload: undefined, kind: 'blob' },
    { payload: 'bytes' as const, kind: 'bytes' },
  ])(
    'builds an encoder that hands its chunks over as a $kind by default',
    async ({ payload, kind }) => {
      const recorders = createFakeMediaRecorder();
      const chunks: EncodedChunk[] = [];
      const { createEncoder } = createMediaFactories({
        win: pageWindow(recorders.Ctor),
        ...(payload ? { chunkPayload: payload } : {}),
      });
      const encoder = createEncoder({
        audioClock: () => 0,
        onChunk: (chunk) => chunks.push(chunk),
        onError: () => undefined,
      });
      encoder.start(new MediaStream(), { audioBitsPerSecond: 64_000, timesliceMs: 1000 });
      recorders.instances[0]?.emitData(3);
      await encoder.stop();

      expect(chunks.map((chunk) => kind in chunk)).toEqual([true]);
    },
  );
});
