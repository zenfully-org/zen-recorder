/**
 * Looks at a video encoder about once a second and says when it went quiet: frames wait on it,
 * and it handed none out for three looks in a row and 3 s. Three looks, so that one right after
 * the page stood still (the encoder's outputs wait behind that look) condemns nothing; and 3 s, for
 * looks that come faster than once a second (a hidden Chrome page wakes on more than one clock).
 * After it said so, it starts counting again. Returns what stops it.
 */

/** A recording's clock, as the encoder of its video track borrows it. */
export interface EncoderClock {
  /**
   * Calls `handler` about every `ms` milliseconds, from more than one source if need be (a hidden
   * Chrome page wakes its timers once a minute), and returns what stops it.
   */
  every: (ms: number, handler: () => void) => () => void;
  /** Milliseconds, for how long the encoder has been quiet. */
  now: () => number;
}

export interface EncoderWatchDeps extends EncoderClock {
  /** Whether frames wait on the encoder now: frames it holds, or a flush it owes. */
  waits: () => boolean;
  /** How many frames the encoder has handed out so far. */
  handedOut: () => number;
  onQuiet: (quietMs: number) => void;
}

const WATCH_MS = 1_000;
const QUIET_LOOKS = 3;
const QUIET_MS = 3_000;

export function watchEncoder(deps: EncoderWatchDeps): () => void {
  let quietLooks = 0;
  let heardAt = deps.now();
  let handedOutBefore = deps.handedOut();
  return deps.every(WATCH_MS, () => {
    const at = deps.now();
    const handedOut = deps.handedOut();
    const quiet = deps.waits() && handedOut === handedOutBefore;
    handedOutBefore = handedOut;
    quietLooks = quiet ? quietLooks + 1 : 0;
    if (!quiet) heardAt = at;
    if (quietLooks < QUIET_LOOKS || at - heardAt < QUIET_MS) return;
    const quietMs = at - heardAt;
    quietLooks = 0;
    heardAt = at;
    deps.onQuiet(quietMs);
  });
}
