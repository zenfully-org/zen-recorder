import { describe, expect, it } from 'vitest';
import { createLayoutReport } from './create-layout-report';

/** A report and the lines it wrote. */
function setup() {
  const lines: string[] = [];
  const report = createLayoutReport({
    log: (level, message) => lines.push(`${level}: ${message}`),
  });
  return { lines, report };
}

const BY_MEDIA = { unknownLayout: 'no call toolbar with a hang-up button' };

describe('createLayoutReport', () => {
  it('says a call is recorded by its media, and what the provider did not find', () => {
    const { lines, report } = setup();
    report(BY_MEDIA);
    expect(lines).toEqual([
      'warn: in a call on a screen this version does not know (no call toolbar with a hang-up button): recording it by its media, without who is in the call',
    ]);
  });

  // The page is read every second: one line per change of what is missing, not one per reading.
  it('says it once for as long as the same thing is missing', () => {
    const { lines, report } = setup();
    report(BY_MEDIA);
    report(BY_MEDIA);
    report({});
    report(BY_MEDIA);
    expect(lines).toHaveLength(1);
    report({ unknownLayout: 'something else' });
    expect(lines).toHaveLength(2);
  });

  it('says nothing about a page whose screen the provider knows', () => {
    const { lines, report } = setup();
    report({});
    expect(lines).toEqual([]);
  });
});
