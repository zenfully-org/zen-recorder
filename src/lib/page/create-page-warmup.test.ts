import { describe, expect, it } from 'vitest';
import { MIXER_CONTEXT_OPTIONS } from '@/lib/page/mixer-context-options';
import { createFakeAudioContext } from '@/test/fakes/create-fake-audio-context';
import { createPageWarmup } from './create-page-warmup';

/** A page whose autoplay policy says `policy` for audio contexts, its clock at `nowMs`. */
const page = (policy: string, nowMs = 0) => {
  const audio = createFakeAudioContext({ initialState: 'suspended' });
  const navigator = { getAutoplayPolicy: () => policy };
  const win = { AudioContext: audio.Constructor, navigator, performance: { now: () => nowMs } };
  return { audio, win };
};

describe('createPageWarmup', () => {
  it("opens the page's own context, with the mixer's options, once a context may start", () => {
    const { audio, win } = page('allowed');
    createPageWarmup({ win, log: () => undefined }).hold(true);
    expect(audio.constructedWith).toEqual([MIXER_CONTEXT_OPTIONS]);
  });

  it("opens it without an output device where the mixer's has none", () => {
    const { audio, win } = page('allowed');
    createPageWarmup({ win, audioOutput: 'none', log: () => undefined }).hold(true);
    expect(audio.constructedWith).toEqual([{ ...MIXER_CONTEXT_OPTIONS, sinkId: { type: 'none' } }]);
  });

  it('opens none while the autoplay policy blocks contexts, and says it waits', () => {
    const { audio, win } = page('disallowed');
    const lines: string[] = [];
    createPageWarmup({ win, log: (level, message) => lines.push(`${level}: ${message}`) }).hold(
      true,
    );
    expect(audio.constructedWith).toEqual([]);
    expect(lines).toEqual([expect.stringMatching(/^info: audio warm-up: waiting until/)]);
  });

  it('opens the context it is given, in place of the page’s', () => {
    const { audio, win } = page('allowed');
    const given = createFakeAudioContext({ initialState: 'suspended' });
    let made = 0;
    const createWarmContext = () => {
      made += 1;
      return given;
    };
    createPageWarmup({ win, createWarmContext, log: () => undefined }).hold(true);
    expect([made, audio.constructedWith]).toEqual([1, []]);
  });

  it('times the graph’s start on the page’s clock', async () => {
    const { audio, win } = page('allowed', 250);
    const lines: string[] = [];
    createPageWarmup({ win, log: (level, message) => lines.push(`${level}: ${message}`) }).hold(
      true,
    );
    await audio.resume();
    expect(lines).toEqual(['info: audio warm-up: the audio graph runs after 0 ms']);
  });
});
