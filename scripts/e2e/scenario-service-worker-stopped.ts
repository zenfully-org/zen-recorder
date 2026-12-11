/**
 * E2e scenario 108, run against every provider's fixture page on Chrome: Chrome stops the
 * extension's service worker whenever it likes (30 s without an event, a busy machine, a crash of
 * its process), and a recording goes on through it, to one whole file and its notes.
 *
 *   - The worker is stopped on a meeting page that is not recording yet; the call then starts, and
 *     the recording with it.
 *   - It is stopped while the recording runs, while it is paused, and right after Stop, while the
 *     recording is finalized and saved.
 *   - The run wants one file, as long as the time recorded, with both tracks and no silence
 *     outside the pause, its notes, and the recording stored as saved.
 *
 * Firefox skips it: its background is an event page, which no run can stop from outside.
 */
import path from 'node:path';
import type { Browser, Page } from 'puppeteer';
import { z } from 'zod';
import {
  backgroundDiagnostics,
  briefStored,
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButton,
  pressCardButtonWhenShown,
  probe,
  silences,
  sleep,
  storedRecording,
  trackEnds,
  waitFor,
  waitForNewRecording,
} from './harness';
import { waitForNotes } from './notes-files';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const videoModeSchema = z.object({ videoMode: z.string() });

/** How far the file's length may be from the time recorded (start-up, the Stop's last chunk). */
const LENGTH_TOLERANCE_S = 1.5;

/** How many times the worker is stopped in a row while recording, and how far apart. */
const STOPS_IN_A_ROW = 8;
const STOP_EVERY_MS = 1_700;
/** What the background writes to Diagnostics as it starts. */
const BACKGROUND_STARTED = 'background started';

/** Stops the extension's service worker, as Chrome does when it is idle; returns when it did. */
async function stopServiceWorker(browser: Browser, when: string): Promise<void> {
  const target = await browser.waitForTarget(
    (candidate) =>
      candidate.type() === 'service_worker' && candidate.url().startsWith('chrome-extension://'),
    { timeout: 10_000 },
  );
  const worker = await target.worker();
  if (worker === null) throw new Error(`the service worker had no worker to stop ${when}`);
  await worker.close();
  console.log(`  service worker stopped ${when}`);
}

/** Counts the background's starts in Diagnostics. */
async function backgroundStarts(page: Page): Promise<number> {
  return (await backgroundDiagnostics(page)).filter((line) => line.includes(BACKGROUND_STARTED))
    .length;
}

/** Records with the worker stopped at every stage; returns the recording and its timings. */
async function recordThroughStops(browser: Browser, page: Page) {
  await stopServiceWorker(browser, 'before the call');
  await sleep(1_000);
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  const startedAt = await waitFor(
    'recording started',
    () => page.evaluate(() => window.__zenRecorderPage?.snapshot().recordingStartedAt),
    20_000,
  );
  await waitForEveryTrack(page, id);
  await sleep(2_000);
  await stopServiceWorker(browser, 'while recording');
  await sleep(6_000);
  // Again and again: each stop lands somewhere else in a chunk's way to the store.
  for (let stop = 1; stop <= STOPS_IN_A_ROW; stop += 1) {
    await stopServiceWorker(
      browser,
      `while recording (${stop} of ${STOPS_IN_A_ROW}, ${STOP_EVERY_MS} ms apart)`,
    );
    await sleep(STOP_EVERY_MS);
  }
  const pausedAt = Date.now();
  await pressCardButtonWhenShown(page, 'Pause');
  await sleep(500);
  await stopServiceWorker(browser, 'while paused');
  await sleep(3_000);
  const resumedAt = Date.now();
  await pressCardButtonWhenShown(page, 'Resume');
  await sleep(5_000);
  const stoppedAt = Date.now();
  await pressCardButton(page, 'Stop');
  await sleep(300);
  await stopServiceWorker(browser, 'right after Stop');
  return { id, expectedS: (stoppedAt - startedAt - (resumedAt - pausedAt)) / 1000 };
}

/** What the folder and the store hold once the recording is saved, against what they should. */
async function checkSaved(
  page: Page,
  recording: { id: string; expectedS: number },
  before: ReadonlySet<string>,
): Promise<string[]> {
  const { id, expectedS } = recording;
  const file = await waitForNewRecording(before);
  const saved = await waitFor(
    'the recording stored as saved',
    async () => {
      const stored = await storedRecording(page, id);
      return stored?.status === 'saved' ? stored : null;
    },
    60_000,
  ).catch(() => null);
  await sleep(3_000);
  const files = await newRecordings(before);
  const info = await inspectWebm(file);
  const ends = await trackEnds(file);
  const gaps = silences(file, 0.3);
  const notes = await waitForNotes(file).catch(() => null);
  console.log(`  saved: ${path.basename(file)} → ${describeWebm(info)}`);
  console.log(`  recorded ${expectedS.toFixed(2)} s; tracks end at ${JSON.stringify(ends)}`);
  console.log(`  silences ≥ 0.3 s: ${JSON.stringify(gaps)}`);
  console.log(
    `  stored recording: ${JSON.stringify(briefStored(saved ?? (await storedRecording(page, id))))}`,
  );
  const problems: string[] = [];
  if (files.length !== 1) problems.push(`${files.length} files saved: ${files.join(', ')}`);
  if (saved === null) problems.push('the recording was never stored as saved');
  if (notes === null) problems.push('no notes next to the file');
  if (ends.audioS === null || ends.videoS === null) {
    problems.push(`the file holds ${describeWebm(info)}`);
  }
  const length = Math.max(ends.audioS ?? 0, ends.videoS ?? 0);
  if (Math.abs(length - expectedS) > LENGTH_TOLERANCE_S) {
    problems.push(`the file is ${length.toFixed(2)} s long, ${expectedS.toFixed(2)} s recorded`);
  }
  // The fixture's audio never pauses: a silence is audio the worker's stop lost.
  if (gaps.length > 0) problems.push(`silent stretches in the audio: ${JSON.stringify(gaps)}`);
  return problems;
}

export async function scenarioServiceWorkerStopped({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 108: Chrome stops the service worker before, during, while paused and after a recording → one whole file and its notes`,
  );
  if (E2E_BROWSER !== 'chrome') {
    console.log('  skipped: only Chrome stops the background from outside');
    return;
  }
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  const video = videoModeSchema.safeParse(await probe(page, 'settings:video-on'));
  if (!video.success || video.data.videoMode !== 'tiles') {
    throw new Error('could not switch video on through the debug probe');
  }
  const startsBefore = await backgroundStarts(page);
  const recording = await recordThroughStops(browser, page);
  const problems = await checkSaved(page, recording, before);
  for (const line of (await backgroundDiagnostics(page)).filter((l) => l.includes(recording.id))) {
    console.log(`  diagnostics: ${line}`);
  }
  const starts = (await backgroundStarts(page)) - startsBefore;
  console.log(`  the background started ${starts} times`);
  // Each stop is followed by a start, the last one by the probes' reads at the latest.
  if (starts < STOPS_IN_A_ROW + 4) {
    problems.push(`the background started ${starts} times for ${STOPS_IN_A_ROW + 4} stops`);
  }
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '108',
  // Next to scenario 98: both restart the background in the middle of a recording's life.
  after: '98',
  scenario: scenarioServiceWorkerStopped,
} satisfies ScenarioRegistration;
