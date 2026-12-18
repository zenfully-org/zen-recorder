/**
 * E2e scenario 133, run against every provider's fixture page on Chrome: a recording whose page
 * logs a warning, then the extension reloaded while it records, as the reload icon in
 * chrome://extensions does after the person unzipped a new version over its folder, and
 * chrome://extensions lists nothing of the extension's afterwards.
 *
 * Chrome lists an extension's errors on its card in chrome://extensions with developer mode on,
 * which loading the GitHub build needs, and the warnings and errors its content scripts write to
 * the console as well. Two things put them there:
 *   - At a reload or an update, Chrome invalidates the content scripts' context in every open tab
 *     and runs their teardown, where the storage API throws: the status card's teardown threw
 *     "Extension context invalidated" from its settings listener and stopped there, one error per
 *     open meeting tab, and the rest of it never ran (the old card's `pagehide` listener stayed).
 *   - The status card echoes the page's Diagnostics lines to the console, and wrote a warning at
 *     the console's warning level: a busy machine's "video rate lowered", the audio not started.
 *     Those are faults the recorder noticed and handled, listed as the extension's failures.
 * The scenario turns developer mode on and clears the extension's errors, holds the page's audio
 * as a browser with no audio output does until the page warns that the audio has not started,
 * lets it go, reloads the extension, waits for the new status card to show the recording, hangs
 * up, closes the tab, and wants nothing listed.
 *
 * It leaves the extension on for the scenarios after it. Chrome turns off an unpacked extension
 * when developer mode goes off ("Developer Mode Off. Some extensions were disabled."), unless
 * DevTools loaded it, as the run does. The reload from chrome://extensions loads it again as one
 * the person loaded, so turning developer mode off again left it off, and the next scenario's page
 * had no recorder. The scenario loads it through DevTools again first, and checks it is on.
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
  EXTENSION_DIR,
  listWebm,
  openMeeting,
  overlayState,
  waitFor,
  waitForNewRecording,
} from './harness';
import { holdAudio } from './hold-audio';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const RuntimeErrors = z.array(z.object({ severity: z.string(), message: z.string() }));
const ExtensionState = z.object({
  state: z.string(),
  disableReasons: z.record(z.string(), z.boolean()),
});
/** The page's snapshot says so while a recording with video has had no audio for a few seconds. */
const NoAudio = z.object({ noAudio: z.boolean().optional() });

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

/** Whether the extension is on, and what keeps it off when it is not. */
async function extensionState(browser: Browser, id: string): Promise<string> {
  const { state, disableReasons } = ExtensionState.parse(
    await onExtensionsPage(
      browser,
      `chrome.developerPrivate.getExtensionInfo('${id}').then((info) =>
        ({ state: info.state, disableReasons: info.disableReasons }))`,
    ),
  );
  const reasons = Object.keys(disableReasons).filter((reason) => disableReasons[reason]);
  return reasons.length > 0 ? `${state} (${reasons.join(', ')})` : state;
}

export async function scenarioReloadLeavesNoError({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 133: a page warning, then the extension reloaded mid-recording → nothing on chrome://extensions`,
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
    await holdAudio(page);
    await page.click('#start');
    const recording = await waitFor('a recording', () => currentRecordingId(page), 30_000);
    await waitFor(
      'the page to warn that the audio has not started',
      async () =>
        NoAudio.parse(await page.evaluate(() => window.__zenRecorderPage?.snapshot())).noAudio ===
          true || null,
      20_000,
    );
    await page.evaluate(() => window.__e2eReleaseAudio?.());
    console.log('  the page warned that the audio had not started; the audio let go');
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
    const errors = await listedErrors(browser, id);
    console.log(
      `  chrome://extensions lists ${errors.length} error(s) or warning(s) of the extension`,
    );
    if (errors.length > 0)
      throw new Error(
        `chrome://extensions lists errors or warnings of the extension: ${errors
          .map((error) => `${error.severity} ${error.message}`)
          .join('; ')}`,
      );
  } finally {
    await browser.installExtension(EXTENSION_DIR);
    await setDeveloperMode(browser, false);
  }
  const state = await extensionState(browser, id);
  if (state !== 'ENABLED')
    throw new Error(`the extension is off once developer mode is off again: ${state}`);
}

export const registration = {
  name: '133',
  // Next to scenario 5, which reloads the extension too.
  after: '5',
  scenario: scenarioReloadLeavesNoError,
} satisfies ScenarioRegistration;
