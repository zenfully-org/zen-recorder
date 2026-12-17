/**
 * A background that stops in the middle of a save leaves its recording `finalizing`, and only a
 * recovery pass saves it: the alarm that runs the pass must fire soon after, whatever else is set.
 */
import { describe, expect, it, vi } from 'vitest';
import { ensureRecoveryBy } from './ensure-recovery-by';

function setup(scheduledAt: () => Promise<number | undefined>) {
  const scheduleAt = vi.fn(async (_when: number) => undefined);
  const warn = vi.fn();
  return { deps: { scheduledAt, scheduleAt, warn }, scheduleAt, warn };
}

describe('ensureRecoveryBy', () => {
  it.each([
    { set: 'none', at: undefined, sets: true },
    { set: 'a later one', at: 9_000, sets: true },
    { set: 'one at that time', at: 5_000, sets: false },
    { set: 'an earlier one', at: 2_000, sets: false },
  ])(
    'with $set set, sets the alarm at the time only when it would fire later',
    async ({ at, sets }) => {
      const { deps, scheduleAt } = setup(async () => at);

      await ensureRecoveryBy(deps, 5_000);

      expect(scheduleAt.mock.calls).toEqual(sets ? [[5_000]] : []);
    },
  );

  it('sets the alarm when it cannot tell whether one is set, and says so', async () => {
    const { deps, scheduleAt, warn } = setup(async () => {
      throw new Error('no alarms');
    });

    await ensureRecoveryBy(deps, 5_000);

    expect(scheduleAt).toHaveBeenCalledWith(5_000);
    expect(warn).toHaveBeenCalledWith(
      'could not tell when the recovery pass runs:',
      expect.any(Error),
    );
  });

  it('says so when it cannot set the alarm, and never rejects', async () => {
    const { deps, scheduleAt, warn } = setup(async () => undefined);
    scheduleAt.mockRejectedValue(new Error('quota'));

    await expect(ensureRecoveryBy(deps, 5_000)).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith('could not set the recovery pass:', expect.any(Error));
  });
});
