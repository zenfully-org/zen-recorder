/**
 * The audio graph's clock as the page sees it, held against the wall clock. The graph
 * runs on the audio device's clock; the page reads it through `AudioContext.currentTime`, which
 * Gecko updates in one runnable per trip through the page's task queue
 * (`MediaTrackGraphStableStateRunnable`), so a busy page reads it late, never ahead. The wall clock
 * is only needed for the time the graph does not run at all: before a new context starts, or while
 * the browser holds it suspended (Gecko's `SuspendFromChrome` sends no `statechange`).
 *
 * Each reading bounds the offset `wall - graph`: it is at most the reading's own `wall - graph`
 * (the graph was there by then), and, when the graph time moved since the previous reading, at
 * least the previous reading's wall time minus the new graph time (the page learnt it after that).
 * A stale reading can only loosen the bounds. The offset follows the upper bound down at once and
 * the lower bound up by at most `MAX_DRIFT` of the time passed, which takes in the device's drift.
 * A lower bound further up than `STOP_THRESHOLD_S` is a stop of the graph, and so is any lower
 * bound above the start the first time the graph time moves (a graph that had not run yet). The
 * stop lasts up to the upper bound: no later lower bound can pass it, so a stop the page saw
 * through sparse readings is not measured twice.
 *
 * Diagnostics name the two readings behind each stop, and say when the graph runs more than a
 * stop's threshold ahead of the wall clock at once. A stop followed by such a jump was measured
 * from readings that came late, not from a graph that stood still.
 */

export interface GraphClockDeps {
  /** The wall clock in seconds (monotonic: `performance.now() / 1000`). */
  now: () => number;
  /** The graph's clock as the page reads it (`AudioContext.currentTime`), in seconds. */
  graphTime: () => number;
  /** A line for Diagnostics: a stop and the readings that measured it, or a jump ahead. */
  onLog?: ((message: string) => void) | undefined;
}

/** Wall time the graph stood still: where (its graph time) and for how long. */
export interface GraphStop {
  at: number;
  seconds: number;
}

export interface GraphClock {
  /** Reads both clocks; returns the graph time now, as the wall clock carries it on (seconds). */
  read(): number;
  /** The stops measured since the last call, oldest first. */
  takeStops(): GraphStop[];
  /**
   * Marks this moment. The function returned reads both clocks and says where the moment fell on
   * the graph's clock as the readings place it by then: a stand-still the readings measure only
   * later (the graph stood still before the moment, and the wall clock carried the reading on)
   * moves it back, never before the graph time the page read at the moment.
   */
  mark(): () => number;
}

/** How far the device's clock may run from the wall clock (1 %, a hundred times a crystal's). */
const MAX_DRIFT = 0.01;
/** A graph that falls behind the wall clock by more than this has stood still. */
const STOP_THRESHOLD_S = 0.25;

export function createGraphClock(deps: GraphClockDeps): GraphClock {
  let last = { wall: deps.now(), graph: deps.graphTime() };
  let offset = last.wall - last.graph;
  /** Whether the graph time has moved yet, and the wall time it last did. */
  let running = false;
  let lastMove = last.wall;
  let stops: GraphStop[] = [];

  const read = (): number => {
    const reading = { wall: deps.now(), graph: deps.graphTime() };
    const upper = reading.wall - reading.graph;
    if (offset - upper > STOP_THRESHOLD_S) {
      deps.onLog?.(
        `audio graph ran ${(offset - upper).toFixed(2)} s ahead of the wall clock: currentTime read ${reading.graph.toFixed(3)} s at ${reading.wall.toFixed(3)} s`,
      );
    }
    offset = Math.min(offset, upper);
    if (reading.graph > last.graph) {
      const excess = last.wall - reading.graph - offset;
      if (excess > (running ? STOP_THRESHOLD_S : 0)) {
        const seconds = upper - offset;
        stops = [...stops, { at: last.graph, seconds }];
        deps.onLog?.(
          `audio graph stood still ${seconds.toFixed(2)} s: currentTime read ${last.graph.toFixed(3)} s at ${last.wall.toFixed(3)} s, then ${reading.graph.toFixed(3)} s at ${reading.wall.toFixed(3)} s`,
        );
        offset = upper;
      } else if (excess > 0) {
        offset += Math.min(excess, MAX_DRIFT * (reading.wall - lastMove));
      }
      running = true;
      lastMove = reading.wall;
    }
    last = reading;
    return reading.wall - offset;
  };

  return {
    read,
    takeStops() {
      const taken = stops;
      stops = [];
      return taken;
    },
    mark() {
      const wall = deps.now();
      const floor = deps.graphTime();
      return () => {
        read();
        return Math.max(floor, wall - offset);
      };
    },
  };
}
