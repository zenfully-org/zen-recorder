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
 * A page that was busy can also read graph times from before its busy spell in steps a few
 * milliseconds apart, so the graph time moves between two readings and the earlier one was late
 * all the same (Firefox 162): those readings measure a stop the graph never made. The graph then
 * runs ahead of the wall clock at once, which a graph that stood still never does, and makes up the
 * stop. So a stop of a running graph settles only a quarter second after it was measured (the
 * start of a new graph at once): until then it counts in where this moment is
 * (`unsettledSeconds`), and a jump ahead takes it back, newest first. Only a settled stop becomes
 * silence in the file (`takeStops`).
 *
 * Diagnostics name the two readings behind each stop, say when the graph runs more than a stop's
 * threshold ahead of the wall clock at once, and when that takes a stop back.
 */

export interface GraphClockDeps {
  /** The wall clock in seconds (monotonic: `performance.now() / 1000`). */
  now: () => number;
  /** The graph's clock as the page reads it (`AudioContext.currentTime`), in seconds. */
  graphTime: () => number;
  /** A line for Diagnostics: a stop and its readings, a jump ahead, a stop taken back. */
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
  /** The stops settled since the last call, oldest first. */
  takeStops(): GraphStop[];
  /** The seconds of the stops measured that have not settled yet. */
  unsettledSeconds(): number;
  /** Forgets every stop measured so far, settled or not (a resume cuts them out of the file). */
  forgetStops(): void;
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
/** How long after it was measured a stop may still be taken back. */
const SETTLE_S = 0.25;

/** A stop measured, and the wall time it settles at unless the graph makes it up first. */
interface UnsettledStop {
  stop: GraphStop;
  settlesAt: number;
}

/**
 * Takes `seconds` back from the stops, newest first; a stop left no longer than the threshold is
 * dropped, since the readings would not have measured it. Returns the stops left and those taken.
 */
function takeBack(
  unsettled: UnsettledStop[],
  seconds: number,
): { left: UnsettledStop[]; taken: { at: number; seconds: number }[] } {
  let rest = seconds;
  const left: UnsettledStop[] = [];
  const taken: { at: number; seconds: number }[] = [];
  for (const entry of [...unsettled].reverse()) {
    const part = Math.min(rest, entry.stop.seconds);
    rest -= part;
    taken.push({ at: entry.stop.at, seconds: part });
    const remaining = entry.stop.seconds - part;
    if (remaining > STOP_THRESHOLD_S) {
      left.unshift({ ...entry, stop: { ...entry.stop, seconds: remaining } });
    }
  }
  return { left, taken: taken.filter((part) => part.seconds > 0) };
}

export function createGraphClock(deps: GraphClockDeps): GraphClock {
  let last = { wall: deps.now(), graph: deps.graphTime() };
  let offset = last.wall - last.graph;
  /** Whether the graph time has moved yet, and the wall time it last did. */
  let running = false;
  let lastMove = last.wall;
  let stops: GraphStop[] = [];
  let unsettled: UnsettledStop[] = [];

  const read = (): number => {
    const reading = { wall: deps.now(), graph: deps.graphTime() };
    const upper = reading.wall - reading.graph;
    if (offset - upper > STOP_THRESHOLD_S) {
      deps.onLog?.(
        `audio graph ran ${(offset - upper).toFixed(2)} s ahead of the wall clock: currentTime read ${reading.graph.toFixed(3)} s at ${reading.wall.toFixed(3)} s`,
      );
      const { left, taken } = takeBack(unsettled, offset - upper);
      unsettled = left;
      for (const part of taken) {
        deps.onLog?.(
          `audio graph stop at ${part.at.toFixed(3)} s taken back: the graph made up ${part.seconds.toFixed(2)} s of it`,
        );
      }
    }
    offset = Math.min(offset, upper);
    stops = [
      ...stops,
      ...unsettled.filter((entry) => entry.settlesAt <= reading.wall).map((entry) => entry.stop),
    ];
    unsettled = unsettled.filter((entry) => entry.settlesAt > reading.wall);
    if (reading.graph > last.graph) {
      const excess = last.wall - reading.graph - offset;
      if (excess > (running ? STOP_THRESHOLD_S : 0)) {
        const seconds = upper - offset;
        const stop = { at: last.graph, seconds };
        // A graph that had not run yet has no audio the readings could be late about, and the
        // silence before its first buffer must be there when that buffer is.
        if (running) unsettled = [...unsettled, { stop, settlesAt: reading.wall + SETTLE_S }];
        else stops = [...stops, stop];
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
    unsettledSeconds: () => unsettled.reduce((sum, entry) => sum + entry.stop.seconds, 0),
    forgetStops() {
      stops = [];
      unsettled = [];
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
