/**
 * E2e scenario 109, run against every provider's fixture page: the browser is set to ask where to
 * save each file (Chrome's "Ask where to save each file before downloading", Firefox's "Always ask
 * you where to save files").
 *
 *   - Firefox gives way to the extension's `saveAs: false`: the recording and its notes are saved
 *     without asking.
 *   - Chrome asks for every file an extension saves, whatever it passes, and closing its dialog
 *     cancels the download. A headless Chrome closes every such dialog at once, so the recording's
 *     save fails there: the recording is stored as failed with words that say the Save dialog was
 *     closed, no file is saved, and the popup's row says so and offers Retry save.
 *
 * It runs a browser of its own, set to ask, and headless: a headed Chrome on a bare virtual
 * display has no desktop to show the dialog on, and the download waits for an answer that never
 * comes.
 */
import path from 'node:path';
import type { Browser } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  E2E_BROWSER,
  EXTENSION_DIR,
  launch,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButton,
  probe,
  sleep,
  storedRecording,
  waitFor,
  waitForExtensionReady,
  waitForNewRecording,
} from './harness';
import { waitForNotes } from './notes-files';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { type FixtureTarget, meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const videoModeSchema = z.object({ videoMode: z.string() });
const rowSchema = z.object({ text: z.string(), buttons: z.array(z.string()) });

/** What a failed save's words must say, once Chrome's dialog closed. */
const DIALOG_CLOSED = "the browser's Save dialog was closed";

/** Records a few seconds of audio and stops; returns the page and the recording's id. */
async function recordAndStop(browser: Browser, target: FixtureTarget) {
  const page = await openMeeting(browser, meetingUrl(target));
  const video = videoModeSchema.safeParse(await probe(page, 'settings:video-off'));
  if (!video.success || video.data.videoMode !== 'off') {
    throw new Error('could not switch video off through the debug probe');
  }
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  await sleep(2_000);
  await pressCardButton(page, 'Stop');
  return { page, id };
}

/** Firefox: the recording and its notes are saved, no question asked. */
async function checkSavedWithoutAsking(browser: Browser, target: FixtureTarget): Promise<string[]> {
  const before = new Set(await listWebm());
  const { page, id } = await recordAndStop(browser, target);
  const file = await waitForNewRecording(before);
  const recording = await waitFor(
    'the recording stored as saved',
    async () => {
      const stored = await storedRecording(page, id);
      return stored?.status === 'saved' ? stored : null;
    },
    30_000,
  ).catch(() => null);
  const notes = await waitForNotes(file).catch(() => null);
  console.log(`  saved without asking: ${path.basename(file)}, notes ${notes ? 'too' : 'missing'}`);
  return [
    ...(recording === null ? ['the recording was never stored as saved'] : []),
    ...(notes === null ? ['no notes next to the file'] : []),
  ];
}

/** Chrome: the closed dialog fails the save, in words, and the popup offers Retry save. */
async function checkClosedDialogSaysSo(browser: Browser, target: FixtureTarget): Promise<string[]> {
  const before = new Set(await listWebm());
  const { page, id } = await recordAndStop(browser, target);
  const recording = await waitFor(
    'the recording stored as failed',
    async () => {
      const stored = await storedRecording(page, id);
      return stored?.status === 'failed' ? stored : null;
    },
    30_000,
  );
  console.log(`  ${id}: failed (${recording.error})`);
  const answer = await probe(page, 'popup:recording-row');
  const row = rowSchema.safeParse(answer);
  if (!row.success) throw new Error(`popup:recording-row probe: ${JSON.stringify(answer)}`);
  const buttons = row.data.buttons.join(', ');
  console.log(`  the popup's row: "${row.data.text}", buttons: ${buttons || 'none'}`);
  const files = await newRecordings(before);
  return [
    ...(recording.error?.includes(DIALOG_CLOSED) === true
      ? []
      : [`the failure does not say the Save dialog was closed: ${recording.error}`]),
    ...(row.data.text.includes(DIALOG_CLOSED)
      ? []
      : [`the row does not say why: ${row.data.text}`]),
    ...(row.data.buttons.includes('Retry save')
      ? []
      : [`the row offers ${buttons}, no Retry save`]),
    ...(files.length === 0 ? [] : [`files saved: ${files.join(', ')}`]),
  ];
}

export async function scenarioAskedWhereToSave({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 109: the browser asks where to save each file → Firefox saves without asking; Chrome's closed dialog fails the save, in words, with Retry save`,
  );
  // Headless, whatever the run says: a headless Chrome closes the dialog at once, while a headed
  // one on the run's virtual display (Zoom's jobs on CI) shows none, and the download waits.
  const browser = await launch({ askWhereToSave: true, headless: true });
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, meetingUrl(target));
    const problems =
      E2E_BROWSER === 'chrome'
        ? await checkClosedDialogSaysSo(browser, target)
        : await checkSavedWithoutAsking(browser, target);
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '109',
  // It runs a browser of its own, set to ask where to save each file.
  after: '79',
  scenario: scenarioAskedWhereToSave,
} satisfies ScenarioRegistration;
