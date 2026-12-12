/**
 * E2e scenario 114, run against every provider's fixture page: the Options page names only the
 * settings of the browser it runs in.
 *
 * Firefox hides WebCodecs from web pages under its fingerprinting protection
 * (`privacy.resistFingerprinting`), and a recording then has no video, so its Options page says so
 * beside the video settings. Chrome has no such setting, and its Options page named Firefox's all
 * the same. The page's text, read through the background (`options:text`), must name the setting
 * in Firefox, and no setting of Firefox's in Chrome.
 */
import { z } from 'zod';
import { E2E_BROWSER, openMeeting, probe } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';

/** Settings only Firefox has, which a page of the extension may name in Firefox alone. */
const FIREFOX_ONLY = ['resistFingerprinting', 'about:config', 'about:addons'];

const optionsTextSchema = z.object({ text: z.string().nullable() });

export async function scenarioOptionsOwnSettings({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 114: the Options page names only the settings of the browser it runs in`,
  );
  // The page only relays the probe: the background opens the Options page and reads it.
  const page = await openMeeting(browser, meetingUrl(target));
  const answer = await probe(page, 'options:text');
  await page.close();
  const parsed = optionsTextSchema.safeParse(answer);
  if (!parsed.success) throw new Error(`options:text probe: ${JSON.stringify(answer)}`);
  const text = parsed.data.text;
  if (text === null) throw new Error('the Options page showed no title');
  const named = FIREFOX_ONLY.filter((setting) => text.includes(setting));
  console.log(`  Firefox settings the page names: ${named.length > 0 ? named.join(', ') : 'none'}`);
  if (E2E_BROWSER === 'chrome' && named.length > 0) {
    throw new Error(`the Options page in Chrome names Firefox's ${named.join(', ')}`);
  }
  if (E2E_BROWSER !== 'chrome' && !named.includes('resistFingerprinting')) {
    throw new Error('the Options page in Firefox no longer says resistFingerprinting hides video');
  }
}

// Beside scenario 22, the other one that reads the Options page.
export const registration = {
  name: '114',
  after: '22',
  scenario: scenarioOptionsOwnSettings,
} satisfies ScenarioRegistration;
