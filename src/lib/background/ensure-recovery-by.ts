/**
 * Makes sure the recovery alarm fires by `when`: it keeps an alarm set at that time or earlier, and
 * sets it to `when` otherwise. A background that stops in the middle of a save leaves the recording
 * `finalizing`, and a background that stops when idle starts again only for an event: without an
 * alarm, nothing saved the file until the person opened the popup, a meeting or the browser again.
 * When it cannot tell, it sets the alarm. Never rejects.
 */
export interface EnsureRecoveryDeps {
  /** When the recovery alarm fires (epoch ms), or `undefined` when none is set. */
  scheduledAt: () => Promise<number | undefined>;
  /** Sets the recovery alarm to fire at `when` (epoch ms), in place of any set before. */
  scheduleAt: (when: number) => Promise<void>;
  /** Where a failure is reported (the diagnostics log). */
  warn: (message: string, detail?: unknown) => void;
}

export async function ensureRecoveryBy(deps: EnsureRecoveryDeps, when: number): Promise<void> {
  const scheduled = await deps.scheduledAt().catch((error: unknown) => {
    deps.warn('could not tell when the recovery pass runs:', error);
    return undefined;
  });
  if (scheduled !== undefined && scheduled <= when) return;
  await deps
    .scheduleAt(when)
    .catch((error: unknown) => deps.warn('could not set the recovery pass:', error));
}
