/**
 * E2e scenario 123, run against every provider's fixture page: the popup's heading, "Zen
 * Recorder", keeps to one line beside Diagnostics and Settings, and the header row fits the popup.
 *
 * The popup is 400 px wide, and its words take the browser's own sans-serif font. Chrome on Linux
 * draws it with DejaVu Sans, wider than the fonts Firefox and the other systems use, and the
 * heading broke onto two lines there, beside two buttons that kept to one. The test browser may
 * not open the extension's pages, so the background opens the popup's page in a tab of its own,
 * where it is as wide as the real popup, and reads it (the `popup:header` probe of test builds).
 */
import { z } from 'zod';
import { openMeeting, probe } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';

const headerSchema = z.object({ heading: z.string(), lines: z.number(), overflow: z.number() });

export async function scenarioPopupHeadingOneLine({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(`▶ ${target.id} scenario 123: the popup's heading keeps to one line`);
  const page = await openMeeting(browser, meetingUrl(target));
  const answer = await probe(page, 'popup:header');
  await page.close();
  const header = headerSchema.safeParse(answer);
  if (!header.success) throw new Error(`popup:header probe: ${JSON.stringify(answer)}`);
  const { heading, lines, overflow } = header.data;
  console.log(
    `  "${heading}": ${lines} line(s), the header row ${overflow} px wider than the popup`,
  );
  const problems = [
    ...(lines === 1 ? [] : [`the heading "${heading}" takes ${lines} lines, not 1`]),
    ...(overflow <= 0 ? [] : [`the header row is ${overflow} px wider than the popup`]),
  ];
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '123',
  after: '55',
  scenario: scenarioPopupHeadingOneLine,
} satisfies ScenarioRegistration;
