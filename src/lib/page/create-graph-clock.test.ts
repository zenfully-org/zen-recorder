import { describe, expect, it } from 'vitest';
import { createGraphClock } from './create-graph-clock';

/** A graph clock read at scripted moments: `at(wall, graph)` is one reading of both clocks. */
function setup(start: { wall: number; graph: number } = { wall: 100, graph: 0 }) {
  let wall = start.wall;
  let graph = start.graph;
  const lines: string[] = [];
  const clock = createGraphClock({
    now: () => wall,
    graphTime: () => graph,
    onLog: (line) => lines.push(line),
  });
  return {
    clock,
    /** What the clock logged. */
    lines,
    at(nextWall: number, nextGraph: number) {
      wall = nextWall;
      graph = nextGraph;
      return clock.read();
    },
    /** Both clocks move on, and nobody reads them. */
    move(nextWall: number, nextGraph: number) {
      wall = nextWall;
      graph = nextGraph;
    },
  };
}

describe('createGraphClock', () => {
  it('tells the graph time now from the wall clock while the graph runs', () => {
    const { clock, at } = setup();
    expect(at(100.1, 0.1)).toBeCloseTo(0.1, 9);
    expect(at(100.5, 0.5)).toBeCloseTo(0.5, 9);
    expect(clock.takeStops()).toEqual([]);
  });

  it('is not misled by a reading the busy page has not updated yet', () => {
    const { clock, at } = setup();
    at(101, 1);
    // A 2.5 s long task: the page still shows the graph time from before it.
    expect(at(103.5, 1)).toBeCloseTo(3.5, 9);
    expect(at(103.6, 3.6)).toBeCloseTo(3.6, 9);
    expect(clock.takeStops()).toEqual([]);
  });

  it.each([
    ['slow', 0.995],
    ['fast', 1.005],
  ])('follows a device clock 0.5 %% %s against the wall clock, with no stop', (_label, rate) => {
    const { clock, at } = setup();
    let graphNow = 0;
    for (let step = 1; step <= 36_000; step++) {
      graphNow = at(100 + step / 10, (step / 10) * rate);
    }
    expect(clock.takeStops()).toEqual([]);
    expect(Math.abs(graphNow - 3600 * rate)).toBeLessThan(0.15);
  });

  it('measures a stop: the graph stands still while wall time runs', () => {
    const { clock, at } = setup();
    at(101, 1);
    at(101.1, 1.1);
    // Suspended with no event: the page keeps reading the same graph time.
    expect(at(101.5, 1.1)).toBeCloseTo(1.5, 9);
    expect(at(104.1, 1.1)).toBeCloseTo(4.1, 9);
    expect(clock.takeStops()).toEqual([]);
    // Running again: the graph was at 1.2 by 104.2, so it stood still for 3 s at most; it moved
    // after 104.1, so for 2.9 s at least. The stop is the upper bound, which no later reading
    // can pass. It counts at once, and settles a quarter second later.
    expect(at(104.2, 1.2)).toBeCloseTo(1.2, 9);
    expect(clock.unsettledSeconds()).toBeCloseTo(3, 9);
    expect(clock.takeStops()).toEqual([]);
    at(104.5, 1.5);
    expect(clock.unsettledSeconds()).toBe(0);
    const [stop, ...others] = clock.takeStops();
    expect(others).toEqual([]);
    expect(stop?.at).toBe(1.1);
    expect(stop?.seconds).toBeCloseTo(3, 9);
    expect(clock.takeStops()).toEqual([]);
  });

  it('measures a graph that starts after the clock (a new context), however short the wait', () => {
    const late = setup();
    late.at(100.5, 0);
    late.at(101.4, 0);
    late.at(101.45, 0.05);
    late.at(101.75, 0.35);
    const [stop] = late.clock.takeStops();
    expect(stop?.at).toBe(0);
    expect(stop?.seconds).toBeCloseTo(1.4, 9);
    const brief = setup();
    brief.at(100.1, 0);
    brief.at(100.2, 0);
    brief.at(100.21, 0.01);
    brief.at(100.5, 0.3);
    expect(brief.clock.takeStops()[0]?.seconds).toBeCloseTo(0.2, 9);
  });

  it('measures the start-up in one piece when the busy page reads the clocks seldom', () => {
    const { clock, at } = setup();
    at(100.7, 0);
    // The graph starts at 101.33; the next reading only comes at 101.4, then they come often.
    at(101.4, 0.07);
    at(101.45, 0.12);
    at(101.5, 0.17);
    at(101.7, 0.37);
    const stops = clock.takeStops();
    expect(stops).toHaveLength(1);
    expect(stops[0]?.seconds).toBeCloseTo(1.33, 9);
  });

  it('measures nothing at the start of a graph that was already running', () => {
    const { clock, at } = setup({ wall: 100, graph: 7 });
    at(100.05, 7.05);
    at(100.1, 7.1);
    expect(clock.takeStops()).toEqual([]);
  });

  it('names the two readings that measured a stop', () => {
    const { at, lines } = setup();
    at(101, 1);
    at(104.1, 1.1);
    expect(lines).toEqual([]);
    at(104.2, 1.2);
    expect(lines).toEqual([
      'audio graph stood still 3.00 s: currentTime read 1.100 s at 104.100 s, then 1.200 s at 104.200 s',
    ]);
  });

  it('logs nothing for a graph that drifts', () => {
    const { at, lines } = setup();
    for (let step = 1; step <= 600; step++) at(100 + step / 10, (step / 10) * 1.005);
    expect(lines).toEqual([]);
  });

  it('lets a stall shorter than a quarter second pass', () => {
    const { clock, at } = setup();
    at(101, 1);
    at(101.2, 1);
    at(101.25, 1.05);
    expect(clock.takeStops()).toEqual([]);
  });

  describe('mark', () => {
    it('places the moment it marks on the graph clock, as a reading then would', () => {
      const { clock, at, move } = setup();
      at(101, 1);
      move(101.05, 1);
      const marked = clock.mark();
      move(101.3, 1.3);
      expect(marked()).toBeCloseTo(1.05, 9);
    });

    it('moves the moment back by a stand-still of the graph that the next readings measure', () => {
      const { clock, at, move } = setup();
      at(101, 1);
      at(101.1, 1.1);
      // The graph stands still from 101.1 to 104.1; readings this sparse cannot tell yet.
      at(104.4, 1.4);
      move(104.5, 1.4);
      const marked = clock.mark();
      move(104.6, 1.6);
      // Read then: 4.5, three seconds past where the graph was.
      expect(marked()).toBeCloseTo(1.5, 9);
      at(104.9, 1.9);
      expect(clock.takeStops().map((stop) => stop.at)).toEqual([1.4]);
    });

    it('never moves the moment back past the graph time the page read when it was marked', () => {
      const { clock, at, move } = setup();
      at(101, 1);
      at(101.1, 1.1);
      // Marked while the graph stands still (from 101.1 to 104.1).
      move(102, 1.1);
      const marked = clock.mark();
      at(104.1, 1.1);
      at(104.2, 1.2);
      expect(marked()).toBe(1.1);
    });
  });

  it('measures a graph that runs at half speed, in stops of a quarter second or more', () => {
    const { clock, at } = setup();
    at(100.1, 0.1);
    for (let step = 2; step <= 61; step++) at(100 + step / 10, 0.1 + (step - 1) / 20);
    const stops = clock.takeStops();
    expect(stops.length).toBeGreaterThan(5);
    expect(stops.every((stop) => stop.seconds > 0.25)).toBe(true);
    const total = stops.reduce((sum, stop) => sum + stop.seconds, clock.unsettledSeconds());
    expect(total).toBeGreaterThan(2.6);
    expect(total).toBeLessThan(3);
  });
});

describe('createGraphClock, after readings that came late', () => {
  it('takes back a stop the graph makes up before it settles: the readings that measured it were late', () => {
    const { clock, at, lines } = setup();
    at(102, 2);
    // After a 2.5 s busy spell the page reads graph times from before it, a few milliseconds
    // apart, then the graph time now (Firefox 162 on CI: 4.160 s, 4.216 s 4 ms later, then 6.664 s).
    at(104.5, 2.01);
    at(104.504, 2.066);
    expect(clock.unsettledSeconds()).toBeCloseTo(2.438, 9);
    expect(at(104.51, 4.51)).toBeCloseTo(4.51, 9);
    expect(clock.unsettledSeconds()).toBe(0);
    at(105, 5);
    expect(clock.takeStops()).toEqual([]);
    expect(lines).toEqual([
      'audio graph stood still 2.44 s: currentTime read 2.010 s at 104.500 s, then 2.066 s at 104.504 s',
      'audio graph ran 2.44 s ahead of the wall clock: currentTime read 4.510 s at 104.510 s',
      'audio graph stop at 2.010 s taken back: the graph made up 2.44 s of it',
    ]);
  });

  it('keeps the part of a stop the graph does not make up', () => {
    const { clock, at } = setup();
    at(101, 1);
    at(104.1, 1.1);
    at(104.2, 1.2);
    // The graph stood still 3 s, and the readings it was measured from were 1 s late.
    at(104.3, 2.3);
    expect(clock.unsettledSeconds()).toBeCloseTo(2, 9);
    at(104.6, 2.6);
    expect(clock.takeStops()).toEqual([{ at: 1.1, seconds: expect.closeTo(2, 9) }]);
  });

  it('forgets the stops measured so far, settled or not', () => {
    const { clock, at } = setup();
    at(101, 1);
    at(104.1, 1.1);
    at(104.2, 1.2);
    at(104.5, 1.5);
    at(107.5, 1.5);
    at(107.6, 1.6);
    expect(clock.unsettledSeconds()).toBeGreaterThan(0);
    clock.forgetStops();
    expect(clock.unsettledSeconds()).toBe(0);
    at(108, 2);
    expect(clock.takeStops()).toEqual([]);
  });
});
