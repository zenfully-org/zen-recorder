/**
 * Keeps a background that stops when idle alive while it works alone. Chrome stops an extension's
 * service worker 30 s after its last event or extension API call, whatever its own promises still
 * do, and a remux of an hour of video takes longer without a call. While any work it holds runs,
 * this calls the API as the work starts and every 20 s; a call that fails changes nothing for the
 * work. The call can do more than keep it alive: the background's makes sure the recovery pass
 * comes back for the work should Chrome stop the worker anyway (a crash of its process).
 */
export interface KeepAliveDeps<T> {
  /** A cheap extension API call (one that sets the recovery alarm, `ensureRecoveryBy`). */
  ping: () => Promise<unknown>;
  setInterval: (handler: () => void, ms: number) => T;
  clearInterval: (id: T) => void;
}

export interface KeepAlive {
  /** Runs `work`, keeping the background alive until it settles. */
  hold<R>(work: () => Promise<R>): Promise<R>;
}

const PING_EVERY_MS = 20_000;

export function createKeepAlive<T>(deps: KeepAliveDeps<T>): KeepAlive {
  let running = 0;
  let timer: { id: T } | null = null;

  const release = (): void => {
    running--;
    if (running > 0 || !timer) return;
    deps.clearInterval(timer.id);
    timer = null;
  };

  return {
    async hold(work) {
      running++;
      const ping = () => {
        deps.ping().catch(() => undefined);
      };
      if (!timer) {
        ping();
        timer = { id: deps.setInterval(ping, PING_EVERY_MS) };
      }
      try {
        return await work();
      } finally {
        release();
      }
    },
  };
}
