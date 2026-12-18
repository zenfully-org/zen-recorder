import { describe, expect, it } from 'vitest';
import { watchEncoder } from './watch-encoder';

/** One look: how long after the previous one, and what it sees. */
interface Look {
  afterMs: number;
  waits: boolean;
  handedOut: number;
}

const looks = (count: number, look: Look): Look[] => Array.from({ length: count }, () => look);
const quietLook: Look = { afterMs: 1_000, waits: true, handedOut: 0 };

const cases: { name: string; looks: Look[]; quiet: number[] }[] = [
  {
    name: 'says so once frames wait and none came out for three looks and 3 s',
    looks: looks(3, quietLook),
    quiet: [3_000],
  },
  {
    name: 'waits for 3 s when the looks come faster than once a second',
    looks: looks(6, { ...quietLook, afterMs: 500 }),
    quiet: [3_000],
  },
  {
    name: 'needs three looks when they come slower than once a second',
    looks: looks(3, { ...quietLook, afterMs: 60_000 }),
    quiet: [180_000],
  },
  {
    name: 'condemns nothing on a look right after the page stood still',
    looks: [
      { ...quietLook, afterMs: 8_000 },
      { afterMs: 1_000, waits: true, handedOut: 1 },
    ],
    quiet: [],
  },
  {
    name: 'leaves an encoder that keeps handing frames out',
    looks: Array.from({ length: 6 }, (_, i) => ({ afterMs: 1_000, waits: true, handedOut: i + 1 })),
    quiet: [],
  },
  {
    name: 'leaves an encoder that holds nothing, however long nothing comes',
    looks: looks(10, { ...quietLook, waits: false }),
    quiet: [],
  },
  {
    name: 'starts counting again from a frame that came out',
    looks: [
      ...looks(2, quietLook),
      { afterMs: 1_000, waits: true, handedOut: 1 },
      ...looks(2, { afterMs: 1_000, waits: true, handedOut: 1 }),
    ],
    quiet: [],
  },
  {
    name: 'starts counting again after it said so',
    looks: looks(6, quietLook),
    quiet: [3_000, 3_000],
  },
];

describe('watchEncoder', () => {
  it.each(cases)('$name', ({ looks: seen, quiet }) => {
    let clock = 0;
    let current: Look = { afterMs: 0, waits: false, handedOut: 0 };
    const handlers: (() => void)[] = [];
    const said: number[] = [];
    let stopped = false;
    const stop = watchEncoder({
      every: (ms, handler) => {
        expect(ms).toBe(1_000);
        handlers.push(handler);
        return () => {
          stopped = true;
        };
      },
      now: () => clock,
      waits: () => current.waits,
      handedOut: () => current.handedOut,
      onQuiet: (quietMs) => said.push(quietMs),
    });
    for (const look of seen) {
      clock += look.afterMs;
      current = look;
      for (const handler of handlers) handler();
    }
    expect(said).toEqual(quiet);
    stop();
    expect(stopped).toBe(true);
  });
});
