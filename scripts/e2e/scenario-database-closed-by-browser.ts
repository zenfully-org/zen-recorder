/**
 * E2e scenario 127, Chrome only, run against every provider's fixture page: the browser closes the
 * extension's database connection mid-recording → the recording is saved whole.
 *
 * Chrome closes an extension's IndexedDB connection when a write fails on a full disk ("Encountered
 * disk full while committing transaction"), and every later transaction on that connection throws
 * ("The database connection is closing"), even once the disk has room again. The background kept
 * the connection it opened at its start, so it stored nothing more: the page held the recording
 * until it gave up, and no file was saved. The scenario closes the connection the way Chrome does,
 * through `chrome://indexeddb-internals`' Force close (a full disk cannot be made on a CI runner),
 * records 15 s more and wants a file as long as the recording. Firefox keeps its connection when a
 * write fails on a full disk, and has no way to close one, so the scenario skips there.
 */

import { expectEventually } from './expect-eventually';
import {
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  openMeeting,
  pressCardButtonWhenShown,
  sleep,
  storedRecording,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** Seconds recorded after the close: the page sends a chunk it got no ack for again after 10 s. */
const AFTER_CLOSE_MS = 15_000;
/** How much shorter than the recording the file may be (the last chunk, the stop's own time). */
const SLACK_S = 2;

/** Presses every Force close on Chrome's IndexedDB page; returns how many it pressed. */
async function forceCloseDatabases(context: ScenarioContext): Promise<number> {
  const internals = await context.browser.newPage();
  try {
    await internals.goto('chrome://indexeddb-internals');
    return await waitFor(
      'Force close on chrome://indexeddb-internals',
      async () => {
        // A string, not a function: tsx names the helpers of a function it hands the page.
        const pressed = await internals.evaluate(`(() => {
          const controls = [...document.querySelectorAll('*')].filter(
            (element) => element.children.length === 0 && element.textContent.trim() === 'Force close',
          );
          for (const control of controls) control.click();
          return controls.length;
        })()`);
        return typeof pressed === 'number' && pressed > 0 ? pressed : null;
      },
      10_000,
    );
  } finally {
    await internals.close();
  }
}

export async function scenarioDatabaseClosedByBrowser(context: ScenarioContext): Promise<void> {
  const { browser, target } = context;
  if (E2E_BROWSER !== 'chrome') {
    console.log(
      `▶ ${target.id} scenario 127: skipped (Firefox keeps its database connection when a write fails on a full disk)`,
    );
    return;
  }
  console.log(
    `▶ ${target.id} scenario 127: the browser closes the extension's database connection mid-recording → one whole file`,
  );
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  await page.bringToFront();
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  const startedAt = Date.now();
  await waitForEveryTrack(page, id);
  await sleep(3_000);
  const storedBefore = (await storedRecording(page, id))?.chunkCount ?? 0;
  const pressed = await forceCloseDatabases(context);
  await page.bringToFront();
  console.log(
    `  Force close pressed ${pressed} time(s) at ${((Date.now() - startedAt) / 1000).toFixed(1)} s, ${storedBefore} chunks stored`,
  );
  await sleep(AFTER_CLOSE_MS);
  await pressCardButtonWhenShown(page, 'Stop');
  const recordedS = (Date.now() - startedAt) / 1000;
  const file = await waitForNewRecording(before);
  const info = await inspectWebm(file);
  console.log(`  recorded ${recordedS.toFixed(1)} s: ${describeWebm(info)}`);
  await expectEventually(
    'the recording saved',
    async () => (await storedRecording(page, id))?.status,
    'saved',
  );
  if (info.durationS < recordedS - SLACK_S) {
    throw new Error(
      `the file holds ${info.durationS.toFixed(1)} s of a ${recordedS.toFixed(1)} s recording: what was recorded after the close is missing`,
    );
  }
  await page.close();
}

export const registration = {
  name: '127',
  // After 126: it uses the run's browser, which 126 leaves as it was.
  after: '126',
  scenario: scenarioDatabaseClosedByBrowser,
} satisfies ScenarioRegistration;
