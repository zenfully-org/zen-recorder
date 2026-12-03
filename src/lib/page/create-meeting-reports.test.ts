import { describe, expect, it } from 'vitest';
import { createMeetingReports } from './create-meeting-reports';

/** Reports on a page at an address the provider does not know, and the lines they wrote. */
function setup() {
  const lines: string[] = [];
  const report = createMeetingReports({
    readLocation: () => ({ hostname: 'teams.microsoft.com', pathname: '/zz/1' }),
    log: (level, message) => lines.push(`${level}: ${message}`),
  });
  return { lines, report };
}

describe('createMeetingReports', () => {
  it('says what each reading lacks: the address, the screen, then the microphone', () => {
    const { lines, report } = setup();
    report({ meetingId: null, admitted: true });
    report({ meetingId: 'teams-call', admitted: true, unknownLayout: 'no call toolbar' });
    report({ meetingId: 'teams-call', admitted: true, unknownMicState: 'mic-live' });
    expect(lines).toEqual([
      expect.stringMatching(/^warn: in a call, but the address names no meeting/),
      expect.stringMatching(/^warn: in a call on a screen this version does not know/),
      expect.stringMatching(
        /^warn: the microphone button shows a state this version does not know/,
      ),
    ]);
  });

  it('says nothing about a meeting the provider reads in full', () => {
    const { lines, report } = setup();
    report({ meetingId: 'teams-call', admitted: true });
    expect(lines).toEqual([]);
  });
});
