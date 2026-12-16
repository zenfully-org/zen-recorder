/**
 * Drives the compositor at a fixed rate from a main-thread interval (never rAF: it stops in
 * background tabs). Firefox keeps a hidden page's timers at their rate while one of its
 * AudioContexts runs; Chrome wakes them once a second unless the page made a sound in the last
 * 30 s, which the recorder's contexts, playing to no device there, never do. Where the browser
 * does that, `wakes` is a second source the browser keeps running (the audio graph's clock), and
 * each period's tick runs at the first wake of either source.
 * A tick may skip drawing when nothing changed; a heartbeat forces one draw at least every
 * `heartbeatMs` so the encoder timeline keeps advancing.
 */

export interface FrameClockDeps {
  fps: number;
  heartbeatMs: number;
  setInterval: (handler: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  now: () => number;
  /** Returns whether a frame was drawn. */
  onTick: (info: { now: number; forced: boolean }) => boolean | Promise<boolean>;
  onError: (error: Error) => void;
  /** Called with the time of every tick skipped because the previous one was still running. */
  onBusy?: (at: number) => void;
  /**
   * Starts a second source of wake-ups every `periodMs` and returns what stops it: one the
   * browser does not throttle in a hidden page. Without it, every interval wake is a tick.
   */
  wakes?: (periodMs: number, handler: () => void) => () => void;
}

export interface FrameClock {
  start(): void;
  stop(): void;
  setFps(fps: number): void;
  fps(): number;
  running(): boolean;
}

export function createFrameClock(deps: FrameClockDeps): FrameClock {
  let fps = deps.fps;
  let timer: number | null = null;
  let stopWakes: (() => void) | null = null;
  let inFlight = false;
  let lastDrawAt: number | null = null;
  /** With two sources, when the next period's tick is due; the first wake from half a period before takes it. */
  let dueAt: number | null = null;

  const tick = async (): Promise<void> => {
    const now = deps.now();
    if (inFlight) {
      deps.onBusy?.(now);
      return;
    }
    inFlight = true;
    const forced = lastDrawAt === null || now - lastDrawAt >= deps.heartbeatMs;
    try {
      if (await deps.onTick({ now, forced })) lastDrawAt = now;
    } catch (error) {
      deps.onError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      inFlight = false;
    }
  };

  /** A wake of either source: the tick of its period, unless the other source took it already. */
  const wake = (): void => {
    const now = deps.now();
    const period = 1000 / fps;
    if (dueAt !== null && now < dueAt - period / 2) return;
    dueAt = Math.max((dueAt ?? now) + period, now + period / 2);
    void tick();
  };

  const start = (): void => {
    if (timer !== null) return;
    const periodMs = Math.round(1000 / fps);
    if (!deps.wakes) {
      timer = deps.setInterval(() => void tick(), periodMs);
      return;
    }
    dueAt = null;
    timer = deps.setInterval(wake, periodMs);
    stopWakes = deps.wakes(periodMs, wake);
  };

  const stop = (): void => {
    if (timer === null) return;
    deps.clearInterval(timer);
    timer = null;
    stopWakes?.();
    stopWakes = null;
  };

  return {
    start,
    stop,
    setFps(next) {
      const clamped = Math.min(30, Math.max(1, next));
      if (clamped === fps) return;
      fps = clamped;
      if (timer !== null) {
        stop();
        start();
      }
    },
    fps: () => fps,
    running: () => timer !== null,
  };
}
