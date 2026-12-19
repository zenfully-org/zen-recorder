/**
 * E2e scenario 136, Chrome only, run against every provider's fixture page: a browser whose
 * policy forbids every download (Chrome's `DownloadRestrictions` set to 3, as a company sets it on
 * the laptops it manages) when a recording is saved.
 *
 *   - Chrome interrupts the download with `FILE_BLOCKED`, "blocked due to local policy"
 *     (Chromium's `download_interrupt_reason_values.h`). It used to reach the person as that code
 *     alone, in the popup, the tab's toast and Diagnostics.
 *   - The recording is stored as failed with words that name the policy and say to Retry save,
 *     and the popup's row, the tab's error toast and Diagnostics say so too.
 *   - With the policy lifted, Retry save saves the recording: one file.
 *
 * The policy is set for the browser session through `chrome://policy/test`, which Chrome for
 * Testing offers, and lifted again whatever happens, since the rest of the run saves files.
 * Firefox has no such policy, and its downloads API reports every failure of the file as
 * `FILE_FAILED` (Gecko's `ext-downloads.js`), which scenario 117 covers.
 */
import type { Browser, Page } from 'puppeteer';
import { checkFailedSave } from './check-failed-save';
import {
  currentRecordingId,
  E2E_BROWSER,
  listWebm,
  openMeeting,
  sleep,
  waitFor,
  watchToasts,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const POLICY_TEST_PAGE = 'chrome://policy/test';

/** Opens Chrome's policy test page; null when this Chrome does not offer its form. */
async function openPolicyTestPage(browser: Browser): Promise<Page | null> {
  const page = await browser.newPage();
  await page.goto(POLICY_TEST_PAGE, { waitUntil: 'load' });
  const form = await page
    .waitForSelector('pierce/policy-test-row', { timeout: 5_000 })
    .catch(() => null);
  if (form) return page;
  await page.close();
  return null;
}

/** Sets one mandatory policy for the browser session through the test page's form. */
async function setPolicy(page: Page, name: string, value: string): Promise<void> {
  // A click waits for its element to be in view, which a tab that is not in front never is.
  await page.bringToFront();
  const nameInput = await page.waitForSelector('pierce/input.name');
  await nameInput?.click();
  await nameInput?.type(name);
  await page.keyboard.press('Tab');
  // The row draws itself again once it knows the policy: look its value field up after that.
  await sleep(500);
  const valueInput = await page.waitForSelector('pierce/input.value');
  await valueInput?.click();
  await valueInput?.type(value);
  await page.keyboard.press('Tab');
  await (await page.waitForSelector('pierce/#apply-policies'))?.click();
  await sleep(1_000);
}

/** Takes back every policy the test page applied. */
async function revertPolicies(browser: Browser): Promise<void> {
  const page = await browser.newPage();
  await page.goto(POLICY_TEST_PAGE, { waitUntil: 'load' });
  await page.bringToFront();
  await (await page.waitForSelector('pierce/#revert-applied-policies'))?.click();
  await sleep(1_000);
  await page.close();
}

export async function scenarioDownloadBlockedByPolicy({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  if (E2E_BROWSER !== 'chrome') {
    console.log(
      `▶ ${target.id} scenario 136: skipped (Firefox has no policy that blocks downloads, and reports every failure of the file as FILE_FAILED: scenario 117)`,
    );
    return;
  }
  console.log(
    `▶ ${target.id} scenario 136: a policy forbids every download at the save → the failure names the policy, in every place, and Retry save saves once it is lifted`,
  );
  const policies = await openPolicyTestPage(browser);
  if (!policies) {
    throw new Error(
      `this Chrome offers no ${POLICY_TEST_PAGE} form (Chrome for Testing does; another build needs its PolicyTestPageEnabled policy)`,
    );
  }
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  await watchToasts(page);
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  await sleep(2_000);
  try {
    await setPolicy(policies, 'DownloadRestrictions', '3');
  } catch (error) {
    // The rest of the run saves files: never leave a policy half set.
    await revertPolicies(browser);
    throw error;
  } finally {
    await policies.close();
  }
  const problems = await checkFailedSave(page, id, {
    cause: 'policy',
    mend: () => revertPolicies(browser),
    before,
  });
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '136',
  // Beside the other save the browser refuses to write (117).
  after: '117',
  scenario: scenarioDownloadBlockedByPolicy,
} satisfies ScenarioRegistration;
