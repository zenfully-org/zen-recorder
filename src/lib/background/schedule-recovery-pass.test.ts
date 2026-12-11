import { describe, expect, it, vi } from 'vitest';
import { type ScheduleRecoveryDeps, scheduleRecoveryPass } from './schedule-recovery-pass';

/** A start's view of the browser: no recovery alarm set. */
function deps(overrides: Partial<ScheduleRecoveryDeps> = {}) {
  const warnings: unknown[][] = [];
  const schedule = vi.fn(async () => undefined);
  const all: ScheduleRecoveryDeps = {
    alarmSet: async () => false,
    schedule,
    warn: (...args) => warnings.push(args),
    ...overrides,
  };
  return { all, schedule, warnings };
}

describe('scheduleRecoveryPass', () => {
  it('sets the alarm when none is set', async () => {
    const { all, schedule, warnings } = deps();
    expect(await scheduleRecoveryPass(all)).toBe('set');
    expect(schedule).toHaveBeenCalledOnce();
    expect(warnings).toEqual([]);
  });

  it('keeps an alarm already set, so that a start never puts the pass off', async () => {
    // The pass set it to come back for a recording a page might still feed.
    const { all, schedule } = deps({ alarmSet: async () => true });
    expect(await scheduleRecoveryPass(all)).toBe('kept');
    expect(schedule).not.toHaveBeenCalled();
  });

  it('sets the alarm when it cannot tell, and says why', async () => {
    const failure = new Error('alarms unavailable');
    const { all, schedule, warnings } = deps({ alarmSet: async () => Promise.reject(failure) });
    expect(await scheduleRecoveryPass(all)).toBe('unknown');
    expect(schedule).toHaveBeenCalledOnce();
    expect(warnings).toEqual([['could not tell whether the recovery pass is set:', failure]]);
  });

  it('logs an alarm it could not set, and resolves', async () => {
    const failure = new Error('alarms unavailable');
    const { all, warnings } = deps({ schedule: async () => Promise.reject(failure) });
    expect(await scheduleRecoveryPass(all)).toBe('set');
    expect(warnings).toEqual([['could not set the recovery pass:', failure]]);
  });
});
