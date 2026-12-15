/**
 * E2e scenario 116, run against every provider's fixture page: the extension turned off and on
 * again mid-recording, as the browser's extensions page does, records one whole file.
 *
 * Turning the extension off stops its background and the content scripts it had in the meeting
 * tab, the bridge with its status card among them; the page's recorder lives on and keeps
 * recording into what the page holds for the extension. Turned on again, the meeting tab must get a
 * bridge again, and the recorder hand it what it held. Firefox puts the content scripts into the
 * open tabs at every start of an extension. Chrome does not, and tells the extension nothing of it
 * (no `runtime.onInstalled`): the tab stayed without a bridge, its card gone, and a later start
 * saved the seconds before the turn-off as "(recovered)" while the page went on recording for
 * nobody. The background puts the scripts in itself at its own start, when the browser said no
 * other reason for it.
 *
 * The scenario runs a browser of its own: it records, turns the extension off for 20 s, turns it
 * on, waits for the card to say it records, records on and presses Stop. It wants one file, not
 * recovered, as long as the recording ran, with no silence and no hole in the video.
 */
import path from 'node:path';
import type { Browser, Page } from 'puppeteer';
import { readVideoTimeline } from '../bench/read-video-timeline';
import { evaluateInChrome } from './evaluate-in-chrome';
import {
  builtManifest,
  currentRecordingId,
  E2E_BROWSER,
  EXTENSION_DIR,
  inspectWebm,
  launch,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButtonWhenShown,
  silences,
  sleep,
  storedRecording,
  trackEnds,
  waitFor,
  waitForCompleteFile,
  waitForExtensionReady,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const OFF_MS = 20_000;
/** How long the card may take to say it records once the extension is on again. */
const CARD_BACK_MS = 20_000;
/** The longest step between two frames the file may hold: the recorder never stopped. */
const MAX_VIDEO_STEP_S = 1;

/**
 * Turns the extension off or on as the browser's extensions page does: Chrome's page calls
 * `management.setEnabled`; Firefox's add-on manager disables and enables the add-on.
 */
async function setExtensionEnabled(browser: Browser, id: string, enabled: boolean): Promise<void> {
  if (E2E_BROWSER === 'chrome') {
    const page = await browser.newPage();
    try {
      await page.goto('chrome://extensions');
      await page.evaluate(
        `new Promise((resolve, reject) => chrome.management.setEnabled(${JSON.stringify(id)}, ${enabled}, () => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve(true)))`,
      );
    } finally {
      await page.close();
    }
    return;
  }
  await evaluateInChrome(
    browser,
    `ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs').AddonManager.getAddonByID(${JSON.stringify(id)}).then((addon) => addon.${enabled ? 'enable' : 'disable'}()).then(() => true)`,
  );
}

/** The add-on's id: Firefox's from its manifest, Chrome's as the install gave it. */
const extensionId = (installed: string): string =>
  builtManifest().browser_specific_settings?.gecko.id ?? installed;

/** The card's state once it shows the tab again, or null while it is not there. */
const cardState = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.__fixture.overlayState()?.state ?? null);

/** The longest step between two frames of the file, and where it starts. */
async function longestVideoStep(file: string, bytes: number): Promise<{ s: number; at: number }> {
  const times = (await readVideoTimeline(file, bytes)).frames.map((f) => f.t).sort((a, b) => a - b);
  let longest = { s: 0, at: 0 };
  for (let i = 1; i < times.length; i++) {
    const at = times[i - 1] ?? 0;
    const step = (times[i] ?? 0) - at;
    if (step > longest.s) longest = { s: step, at };
  }
  return longest;
}

export async function scenarioExtensionTurnedOffAndOn({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 116: the extension turned off for ${OFF_MS / 1000} s and on again mid-recording → one whole file`,
  );
  const url = meetingUrl(target);
  const browser = await launch();
  try {
    const id = extensionId((await browser.installExtension(EXTENSION_DIR)).id);
    await waitForExtensionReady(browser, url);
    const before = new Set(await listWebm());
    const page = await openMeeting(browser, url);
    await page.bringToFront();
    await page.click('#start');
    const recordingId = await waitFor('recording', () => currentRecordingId(page), 20_000);
    const startedAt = Date.now();
    const elapsed = () => ((Date.now() - startedAt) / 1000).toFixed(1);
    await waitForEveryTrack(page, recordingId);
    await sleep(3_000);
    await setExtensionEnabled(browser, id, false);
    console.log(`  turned off at ${elapsed()} s`);
    await sleep(OFF_MS);
    await setExtensionEnabled(browser, id, true);
    await page.bringToFront();
    const onAt = Date.now();
    console.log(`  turned on at ${elapsed()} s`);
    const state = await waitFor(
      `the status card saying it records within ${CARD_BACK_MS / 1000} s of the turn-on`,
      async () => ((await cardState(page)) === 'recording' ? 'recording' : null),
      CARD_BACK_MS,
    );
    console.log(
      `  the card says ${state} ${((Date.now() - onAt) / 1000).toFixed(1)} s after the turn-on`,
    );
    const still = await currentRecordingId(page);
    if (still !== recordingId) throw new Error(`the page records ${still}, not ${recordingId}`);
    await sleep(5_000);
    await pressCardButtonWhenShown(page, 'Stop');
    const recordedS = (Date.now() - startedAt) / 1000;
    const saved = await waitFor(
      `recording ${recordingId} saved`,
      async () => {
        const recording = await storedRecording(page, recordingId);
        return recording?.status === 'saved' ? recording : null;
      },
      60_000,
    );
    if (saved.recovered === true) throw new Error(`${recordingId} was saved as recovered`);
    const files = await newRecordings(before);
    if (files.length !== 1) {
      throw new Error(
        `${files.length} files, not one: ${files.map((f) => path.basename(f)).join(', ')}`,
      );
    }
    const file = await waitForCompleteFile(files[0] ?? '');
    const info = await inspectWebm(file);
    const ends = await trackEnds(file);
    const gaps = silences(file, 0.3).filter(([start]) => start > 1);
    const step = await longestVideoStep(file, info.bytes);
    console.log(
      `  ${path.basename(file)}: audio ${ends.audioS?.toFixed(2)} s, video ${ends.videoS?.toFixed(2)} s for ${recordedS.toFixed(2)} s recorded, silences ${JSON.stringify(gaps)}, longest video step ${step.s.toFixed(2)} s at ${step.at.toFixed(2)} s`,
    );
    if (ends.audioS === null || Math.abs(ends.audioS - recordedS) > 1.5) {
      throw new Error(
        `the file holds ${ends.audioS} s of audio for ${recordedS.toFixed(2)} s recorded`,
      );
    }
    if (gaps.length > 0) throw new Error(`silence in the file: ${JSON.stringify(gaps)}`);
    if (step.s > MAX_VIDEO_STEP_S) {
      throw new Error(`the video steps ${step.s.toFixed(2)} s at ${step.at.toFixed(2)} s`);
    }
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '116',
  // It runs a browser of its own, which it turns the extension off in.
  after: '113',
  scenario: scenarioExtensionTurnedOffAndOn,
} satisfies ScenarioRegistration;
