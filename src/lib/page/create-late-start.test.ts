import { describe, expect, it } from 'vitest';
import { createLateStart } from './create-late-start';

const late = (startedLate: boolean) => {
  const lines: string[] = [];
  const start = createLateStart(startedLate, (level, message) =>
    lines.push(`${level}: ${message}`),
  );
  return { start, lines };
};

describe('createLateStart', () => {
  it.each([
    { startedLate: false, meetingId: 'call-1', records: true, snapshot: {} },
    { startedLate: false, meetingId: null, records: false, snapshot: {} },
    { startedLate: true, meetingId: 'call-1', records: false, snapshot: { reloadNeeded: true } },
    // A landing page the add-on came to says nothing until the person opens a meeting from it.
    { startedLate: true, meetingId: null, records: false, snapshot: {} },
  ])(
    'started late $startedLate, meeting $meetingId: records $records, snapshot $snapshot',
    ({ startedLate, meetingId, records, snapshot }) => {
      const { start } = late(startedLate);
      expect(start.records(meetingId)).toBe(records);
      expect(start.snapshot(meetingId)).toEqual(snapshot);
    },
  );

  it('tells each bridge once, as a warning that names the reload', () => {
    const { start, lines } = late(true);
    start.configured('first');
    start.configured('first');
    expect(lines).toEqual([expect.stringMatching(/^warn: .* reload the tab to record its calls$/)]);
    start.configured('second');
    // A bridge older than bridge ids names none: it is told once too.
    start.configured(undefined);
    start.configured(undefined);
    expect(lines).toHaveLength(3);
  });

  it('tells no bridge anything when it started with its page', () => {
    const { start, lines } = late(false);
    start.configured('first');
    expect(lines).toEqual([]);
  });

  it.each([
    [true, 'Zen Recorder started after this page loaded; reload the tab to record'],
    [false, 'the page names no meeting to record'],
  ])('gives Record a reason that fits (started late %s)', (startedLate, refusal) => {
    expect(late(startedLate).start.refusal).toBe(refusal);
  });
});
