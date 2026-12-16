import { describe, expect, it } from 'vitest';
import { createFakeAudioContext } from '@/test/fakes/create-fake-audio-context';
import { wakeOnAudioClock } from './wake-on-audio-clock';

function setup(startAt = 0) {
  const context = createFakeAudioContext();
  context.advanceGraph(startAt);
  const wakes: number[] = [];
  const stop = wakeOnAudioClock(context, 100, () => wakes.push(context.currentTime));
  return { context, wakes, stop };
}

/** The graph renders `seconds` in steps of `step`, as a running context does. */
function run(context: ReturnType<typeof createFakeAudioContext>, seconds: number, step: number) {
  for (let rendered = 0; rendered < seconds - 1e-9; rendered += step) context.advanceGraph(step);
}

describe('wakeOnAudioClock', () => {
  it('wakes once per period of the graph, whatever the page timers do', () => {
    const { context, wakes } = setup();
    run(context, 1, 0.01);
    expect(wakes).toHaveLength(10);
  });

  it('ends its sources on a grid from where it started, so the wakes do not drift', () => {
    const { context } = setup(2.5);
    run(context, 0.5, 0.01);
    const stops = context.constantSources.map((source) => Number(source.stoppedAt?.toFixed(9)));
    expect(stops).toEqual([2.6, 2.7, 2.8, 2.9, 3, 3.1]);
  });

  it('skips the beats the graph passed before the page heard the last one, rather than catch up', () => {
    const { context, wakes } = setup();
    context.advanceGraph(0.35);
    expect(wakes).toEqual([0.35]);
    expect(context.constantSources.at(-1)?.stoppedAt).toBe(0.4);
  });

  it('plays its sources through a silent gain to the destination, which pulls them', () => {
    const { context } = setup();
    const gain = context.gains[0];
    expect(gain?.gain.value).toBe(0);
    expect(gain?.connected).toEqual([context.destination]);
    expect(context.constantSources[0]?.connected).toEqual([gain]);
    expect(context.constantSources[0]?.started).toBe(true);
  });

  it('wakes no more once stopped, and lets go of its nodes', () => {
    const { context, wakes, stop } = setup();
    run(context, 0.2, 0.01);
    stop();
    run(context, 0.5, 0.01);
    expect(wakes).toHaveLength(2);
    expect(context.gains[0]?.connected).toEqual([]);
    expect(context.constantSources.every((source) => source.connected.length === 0)).toBe(true);
  });
});
