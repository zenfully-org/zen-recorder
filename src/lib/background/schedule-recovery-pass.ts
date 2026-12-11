/**
 * Sets the recovery alarm at a background start, unless one is set already. Setting it replaced
 * the one set before: a start that came while the pass waited to come back for a recording put
 * that off by a whole delay, and a background that starts more often than the delay never ran the
 * pass. When it cannot tell, it sets the alarm. Never rejects.
 */
export interface ScheduleRecoveryDeps {
  /** Whether the recovery alarm is set already. */
  alarmSet: () => Promise<boolean>;
  /** Sets the recovery alarm. */
  schedule: () => Promise<void>;
  /** Where a failure is reported (the diagnostics log). */
  warn: (message: string, detail?: unknown) => void;
}

/** Whether the start kept the alarm it found, set one, or set one without knowing. */
export type RecoveryPlan = 'kept' | 'set' | 'unknown';

export async function scheduleRecoveryPass(deps: ScheduleRecoveryDeps): Promise<RecoveryPlan> {
  const chosen = await deps.alarmSet().then(
    (set): RecoveryPlan => (set ? 'kept' : 'set'),
    (error: unknown) => {
      deps.warn('could not tell whether the recovery pass is set:', error);
      return 'unknown' as const;
    },
  );
  if (chosen !== 'kept') {
    await deps
      .schedule()
      .catch((error: unknown) => deps.warn('could not set the recovery pass:', error));
  }
  return chosen;
}
