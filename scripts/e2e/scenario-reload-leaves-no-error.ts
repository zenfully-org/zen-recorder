/**
 * E2e scenario 133, run against every provider's fixture page on Chrome: the extension is reloaded
 * while a meeting tab records, as the reload icon in chrome://extensions does after the person
 * unzipped a new version over its folder, and chrome://extensions lists no error of the
 * extension's afterwards.
 *
 * Chrome lists an extension's errors on its card in chrome://extensions with developer mode on,
 * which loading the GitHub build needs. At a reload or an update it invalidates the content
 * scripts' context in every open tab and runs their teardown, where the storage API throws: the
 * status card's teardown threw "Extension context invalidated" from its settings listener and
 * stopped there, one error per open meeting tab on the card, and the rest of it never ran (the old
 * card's `pagehide` listener stayed in the page). The scenario turns developer mode on and clears
 * the extension's errors, records, reloads the extension, waits for the new status card to show the
 * recording, hangs up, closes the tab, and wants no error listed, nor the warning of a teardown
 * step that failed. The list holds the content scripts' warnings too, so a busy machine's (the
 * video rate lowered) may be there: they are the recorder's own, and Diagnostics have them.
 *
 * Firefox skips it: it tears an old content script's context down without running its teardown,
 * and it has no such list.
 */
import type { Browser } from 'puppeteer';
import { z } from 'zod';
import { chromeExtensionId } from '../build/get-browser-manifest';
import {
  currentRecordingId,
  E2E_BROWSER,
  listWebm,
  openMeeting,
  overlayState,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const RuntimeErrors = z.array(z.object({ severity: z.string(), message: z.string() }));

/** Runs `expression` in chrome://extensions, where `chrome.developerPrivate` is. */
async function onExtensionsPage(browser: Browser, expression: string): Promise<unknown> {
  const page = await browser.newPage();
  try {
    await page.goto('chrome://extensions');
    return await page.evaluate(expression);
  } finally {
    await page.close();
  }
}

const setDeveloperMode = (browser: Browser, on: boolean) =>
  onExtensionsPage(
    browser,
    `chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: ${on} })`,
  );

/** What chrome://extensions lists on the extension's card, its content scripts' warnings included. */
async function listedErrors(browser: Browser, id: string): Promise<z.infer<typeof RuntimeErrors>> {
  return RuntimeErrors.parse(
    await onExtensionsPage(
      browser,
      `chrome.developerPrivate.getExtensionInfo('${id}').then((info) =>
        info.runtimeErrors.map((error) => ({ severity: error.severity, message: error.message })))`,
    ),
  );
}

export async function scenarioReloadLeavesNoError({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 133: the extension reloaded mid-recording → no error on chrome://extensions`,
  );
  if (E2E_BROWSER !== 'chrome') {
    console.log(
      "  skipped: Firefox runs no old content script's teardown and lists no such errors",
    );
    return;
  }
  const id = chromeExtensionId();
  await setDeveloperMode(browser, true);
  try {
    await onExtensionsPage(
      browser,
      `chrome.developerPrivate.deleteExtensionErrors({ extensionId: '${id}' })`,
    );
    const page = await openMeeting(browser, meetingUrl(target));
    await page.click('#start');
    const recording = await waitFor('a recording', () => currentRecordingId(page), 30_000);
    await waitForEveryTrack(page, recording);
    await onExtensionsPage(
      browser,
      `chrome.developerPrivate.reload('${id}', { failQuietly: true })`,
    );
    console.log('  reloaded the extension mid-recording');
    await waitFor(
      'the reloaded status card to show the recording',
      async () => (await overlayState(page)) === 'recording' || null,
      20_000,
    );
    const before = new Set(await listWebm());
    await page.evaluate(() => window.__fixture.hangup());
    await waitForNewRecording(before);
    await page.close();
    const errors = (await listedErrors(browser, id)).filter(
      (error) => error.severity === 'ERROR' || error.message.includes('teardown'),
    );
    console.log(`  chrome://extensions lists ${errors.length} error(s) of the extension`);
    if (errors.length > 0)
      throw new Error(
        `chrome://extensions lists errors of the extension: ${errors
          .map((error) => `${error.severity} ${error.message}`)
          .join('; ')}`,
      );
  } finally {
    await setDeveloperMode(browser, false);
  }
}

export const registration = {
  name: '133',
  // Next to scenario 5, which reloads the extension too.
  after: '5',
  scenario: scenarioReloadLeavesNoError,
} satisfies ScenarioRegistration;
