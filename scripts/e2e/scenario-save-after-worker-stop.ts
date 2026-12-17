/**
 * E2e scenario 132, run against every provider's fixture page on Chrome: Chrome stops the
 * extension's service worker in the middle of a save, with no meeting tab left open, and the file
 * is saved anyway, once, without anything else starting the worker.
 *
 * Chrome stops an idle worker only between saves (the background keeps itself alive while it
 * saves), but it can stop it anyway: a crash of its process, or DevTools' stop. The recording is
 * then left `finalizing`, and only the recovery pass saves it. The pass ran when the worker started
 * again for some event (the popup, a meeting tab, Chrome's next start), so the file the person
 * looked for after the meeting was not there, possibly for days. The scenario starts a browser of
 * its own, so no tab of the run's can start the worker, waits for its start's recovery pass, records
 * a few seconds, holds the save (`save:hold-next`), closes the meeting tab, stops the worker and
 * then asks the browser nothing: it wants the file in the download folder within three recovery
 * delays, and the recording stored as saved, not as recovered, with one file.
 *
 * Firefox skips it: its background is an event page, which no run can stop from outside.
 */
import { TEST_BUILD_TIMINGS } from '@/wiring/test-build-timings';
import { findExtensionWorker } from './find-extension-worker';
import {
  briefStored,
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  EXTENSION_DIR,
  inspectWebm,
  launch,
  listWebm,
  openMeeting,
  pressCardButtonWhenShown,
  probe,
  sleep,
  storedRecording,
  waitFor,
  waitForExtensionReady,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** How long the file may take once the worker stopped: the pass comes within one delay. */
const FILE_WITHIN_MS = 3 * TEST_BUILD_TIMINGS.recoveryDelayMs;

export async function scenarioSaveAfterWorkerStop({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 132: Chrome stops the service worker in the middle of a save, no tab open → the file is saved anyway`,
  );
  if (E2E_BROWSER !== 'chrome') {
    console.log('  skipped: only Chrome stops the background from outside');
    return;
  }
  const url = meetingUrl(target);
  const browser = await launch();
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, url);
    const page = await openMeeting(browser, url);
    // The pass the background's start set runs first: no alarm is left that would hide the bug.
    await sleep(TEST_BUILD_TIMINGS.recoveryDelayMs + 3_000);
    const before = new Set(await listWebm());
    await page.bringToFront();
    await page.click('#start');
    const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
    await waitForEveryTrack(page, id);
    await sleep(2_000);
    await probe(page, 'save:hold-next');
    await pressCardButtonWhenShown(page, 'Stop');
    await waitFor(
      'the recording being finalized',
      async () => (await storedRecording(page, id))?.status === 'finalizing',
      20_000,
    );
    await page.close();
    const worker = await (await findExtensionWorker(browser)).worker();
    if (worker === null) throw new Error('the service worker had no worker to stop');
    await worker.close();
    const stoppedAt = Date.now();
    console.log('  the meeting tab closed and the worker stopped in the middle of the save');
    let files: string[] = [];
    while (files.length === 0 && Date.now() - stoppedAt < FILE_WITHIN_MS) {
      await sleep(1_000);
      files = (await listWebm()).filter((file) => !before.has(file));
    }
    if (files.length === 0) {
      throw new Error(
        `no file ${FILE_WITHIN_MS / 1000} s after the worker stopped in the middle of the save, with nothing else to start it`,
      );
    }
    console.log(`  the file came ${((Date.now() - stoppedAt) / 1000).toFixed(1)} s after the stop`);
    const reader = await openMeeting(browser, url);
    const stored = await waitFor(
      'the recording stored as saved',
      async () => {
        const one = await storedRecording(reader, id);
        return one?.status === 'saved' ? one : undefined;
      },
      20_000,
    );
    await sleep(2_000);
    files = (await listWebm()).filter((file) => !before.has(file));
    console.log(
      `  stored: ${JSON.stringify({ ...briefStored(stored), recovered: stored.recovered })}`,
    );
    for (const file of files)
      console.log(`  ${path(file)}: ${describeWebm(await inspectWebm(file))}`);
    const problems = [
      ...(files.length === 1 ? [] : [`${files.length} files saved, one expected`]),
      ...(stored.recovered === true ? ['the recording is stored as recovered'] : []),
      ...(files.some((file) => file.includes('(recovered)'))
        ? ['the file is named recovered']
        : []),
    ];
    if (problems.length > 0) throw new Error(problems.join('; '));
    await reader.close();
  } finally {
    await browser.close();
  }
}

/** The file's name, without the folders. */
const path = (file: string): string => file.split(/[\\/]/).slice(-1)[0] ?? file;

export const registration = {
  name: '132',
  // Next to scenario 108: both stop Chrome's service worker in the middle of a recording's life.
  after: '108',
  scenario: scenarioSaveAfterWorkerStop,
} satisfies ScenarioRegistration;
