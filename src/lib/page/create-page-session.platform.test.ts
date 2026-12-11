/**
 * `createPageSession` on a platform that asks for its own options (Chrome): a Port that carries
 * JSON only takes the chunks as bytes, and a remote track plays into Web Audio only while an
 * element plays it too, so the mixer gives each one a muted sink.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupPageSession as setup } from '@/test/page-session-harness';
import type { MixerSink } from './create-mixer';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('createPageSession with the platform options', () => {
  it('records bytes, and plays each remote track on a muted sink, where the platform asks (Chrome)', async () => {
    const sinks: (MixerSink & { playing: boolean })[] = [];
    const createSink = () => {
      const sink: MixerSink & { playing: boolean } = {
        muted: false,
        srcObject: null,
        playing: false,
        play: async () => {
          sink.playing = true;
        },
        pause: () => {
          sink.playing = false;
        },
      };
      sinks.push(sink);
      return sink;
    };
    const { sent, audio, flush, instance, startInCall } = setup({
      defaultFactories: true,
      chunkPayload: 'bytes',
      createSink,
    });
    await startInCall();
    expect(sinks.map((sink) => [sink.muted, sink.playing])).toEqual([[true, true]]);
    expect(sinks[0]?.srcObject).toBe(audio.sources[0]?.mediaStream);
    instance().emitData(5);
    await flush();
    const chunk = sent.find((m) => m.type === 'chunk');
    expect(chunk?.data).toMatchObject({ bytes: expect.any(Uint8Array) });
  });
});
