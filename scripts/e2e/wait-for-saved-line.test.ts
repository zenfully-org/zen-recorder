import { describe, expect, it } from 'vitest';
import { waitForSavedLine } from './wait-for-saved-line';

const STARTED = '15:45:48.427 info: recording r1 started: Fixture call (video/webm)';
const ENDED = '15:46:29.841 info: recording ended (command) after 14 chunks';
const SAVED = '15:46:30.102 info: saved zen-recorder/Fixture call.webm (14 chunks, 1626554 bytes)';

describe('waitForSavedLine', () => {
  it('reads the lines again until the background logged the save, a moment after the file', async () => {
    const reads = [
      [STARTED, ENDED],
      [STARTED, ENDED],
      [STARTED, ENDED, SAVED],
    ];
    let read = 0;
    const result = await waitForSavedLine(async () => reads[Math.min(read++, 2)] ?? [], 1_000, 1);
    expect(result).toEqual({ lines: [STARTED, ENDED, SAVED], chunks: '14' });
    expect(read).toBe(3);
  });

  it('fails with the lines it read when no save is logged in time', async () => {
    await expect(waitForSavedLine(async () => [STARTED, ENDED], 20, 1)).rejects.toThrow(
      `no "saved" line within 0.02 s: ${STARTED} | ${ENDED}`,
    );
  });
});
