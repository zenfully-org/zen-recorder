import { describe, expect, it } from 'vitest';
import { createMicStateReport } from './create-mic-state-report';

/** A report and the lines it wrote. */
function setup() {
  const lines: string[] = [];
  const report = createMicStateReport({
    log: (level, message) => lines.push(`${level}: ${message}`),
  });
  return { lines, report };
}

describe('createMicStateReport', () => {
  it('says the microphone records while its button shows a state the provider does not know', () => {
    const { lines, report } = setup();
    report({ unknownMicState: 'mic-live' });
    expect(lines).toEqual([
      'warn: the microphone button shows a state this version does not know (mic-live): recording the microphone as if it were on',
    ]);
  });

  // The page is read every second: one line per new state, not one per reading.
  it('says it once per state', () => {
    const { lines, report } = setup();
    report({ unknownMicState: 'mic-live' });
    report({ unknownMicState: 'mic-live' });
    report({});
    report({ unknownMicState: 'mic-live' });
    expect(lines).toHaveLength(1);
    report({ unknownMicState: 'mic-other' });
    expect(lines).toHaveLength(2);
  });

  it('says nothing while the provider knows the state', () => {
    const { lines, report } = setup();
    report({});
    expect(lines).toEqual([]);
  });
});
