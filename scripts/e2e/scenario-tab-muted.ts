/**
 * Scenario 119: the meeting tab muted by the browser mid-recording, then unmuted (Chrome's "Mute
 * site" or a tab's speaker icon, Firefox's "Mute tab"). Muting the tab silences what the page
 * plays, never what the recording hears: 6 s unmuted, 8 s muted, 6 s unmuted, then Stop. It wants
 * the card recording throughout, one whole file, the others' audio (the fake remote's 440 Hz)
 * and the microphone (1 kHz) in every span, and no silence anywhere. Chrome plays a muted tab's
 * audio to a fake output and closes the idle device 5 s later, then opens it again at the
 * unmute; an audio context that played to a device stood still meanwhile, about 0.9 s, and the
 * file kept that as silence, the others and the microphone both. A shorter mute reuses the open
 * device and shows nothing. The browser mutes the tab as
 * the person would: Chrome through `chrome.tabs.update` from the extension's service worker,
 * Firefox through the tab's own `toggleMuteAudio` in the browser window.
 */
import path from 'node:path';
import type { Browser, Page } from 'puppeteer';
import { evaluateInChrome } from './evaluate-in-chrome';
import {
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  newRecordings,
  openMeeting,
  overlayState,
  pressCardButton,
  recordingStartedAt,
  silences,
  sleep,
  toneLevel,
  waitFor,
  waitForCompleteFile,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

const REMOTE_HZ = 440;
const MIC_HZ = 1000;
/** Longer than the 5 s Chrome keeps a muted tab's idle output device open. */
const MUTED_MS = 8_000;
const UNMUTED_MS = 6_000;
/** A tone this quiet in a span is gone; the fake media play it near −13 and −27 dB. */
const GONE_DB = -50;

/** Mutes or unmutes the tab at `url` as the browser's own control does; says what it did. */
async function muteTab(browser: Browser, url: string, muted: boolean): Promise<string> {
  if (E2E_BROWSER === 'chrome') {
    const target = await browser.waitForTarget(
      (candidate) =>
        candidate.type() === 'service_worker' && candidate.url().startsWith('chrome-extension://'),
      { timeout: 10_000 },
    );
    const worker = await target.worker();
    if (worker === null) throw new Error("the extension's service worker has no worker to run in");
    return String(
      await worker.evaluate(`(async () => {
        const tabs = await chrome.tabs.query({});
        const tab = tabs.find((t) => (t.url ?? '').startsWith(${JSON.stringify(url)}));
        if (!tab) return 'no tab';
        const updated = await chrome.tabs.update(tab.id, { muted: ${muted} });
        return 'muted: ' + updated.mutedInfo.muted;
      })()`),
    );
  }
  return String(
    await evaluateInChrome(
      browser,
      `(() => {
        for (const win of Services.wm.getEnumerator('navigator:browser')) {
          const tab = win.gBrowser.tabs.find((t) => t.linkedBrowser.currentURI.spec.startsWith(${JSON.stringify(url)}));
          if (!tab) continue;
          if (tab.muted !== ${muted}) tab.toggleMuteAudio();
          return 'muted: ' + tab.muted;
        }
        return 'no tab';
      })()`,
    ),
  );
}

async function expectRecording(page: Page, when: string, problems: string[]): Promise<void> {
  const state = await overlayState(page);
  if (state !== 'recording') problems.push(`${when}: the card says ${state}`);
}

export async function scenarioTabMuted({ browser, target }: ScenarioContext): Promise<void> {
  console.log(`▶ ${target.id} scenario 119: the meeting tab muted by the browser mid-recording`);
  const url = meetingUrl(target);
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, url);
  const problems: string[] = [];
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  const startedAt = await recordingStartedAt(page);
  const at = () => (Date.now() - startedAt) / 1000;
  await sleep(UNMUTED_MS);
  const mutedFrom = at();
  const muted = await muteTab(browser, url, true);
  if (muted !== 'muted: true') throw new Error(`the tab did not mute: ${muted}`);
  console.log(`  tab muted at ${mutedFrom.toFixed(1)} s`);
  await sleep(MUTED_MS);
  await expectRecording(page, 'muted', problems);
  const mutedTo = at();
  const unmuted = await muteTab(browser, url, false);
  if (unmuted !== 'muted: false') throw new Error(`the tab did not unmute: ${unmuted}`);
  console.log(`  tab unmuted at ${mutedTo.toFixed(1)} s`);
  await sleep(UNMUTED_MS);
  await expectRecording(page, 'unmuted again', problems);
  await pressCardButton(page, 'Stop');
  const recorded = at();
  await waitForFinalized(page, [id]);
  const files = await newRecordings(before);
  if (files.length !== 1) problems.push(`${files.length} files for one recording`);
  for (const file of files) {
    const info = await inspectWebm(await waitForCompleteFile(file));
    console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
    const gaps = silences(file, 0.3).filter(([start]) => start > 1);
    if (gaps.length > 0) problems.push(`silences (start s, length s): ${JSON.stringify(gaps)}`);
    const spans: [string, number, number][] = [
      ['before the mute', 2, mutedFrom - 0.5],
      ['muted', mutedFrom + 0.5, mutedTo - 0.5],
      ['after the mute', mutedTo + 0.5, recorded - 0.5],
    ];
    for (const [label, from, to] of spans) {
      const remote = toneLevel(file, REMOTE_HZ, from, to);
      const mic = toneLevel(file, MIC_HZ, from, to);
      console.log(
        `    ${label} ${from.toFixed(1)}-${to.toFixed(1)} s: the others ${remote.toFixed(1)} dB, the microphone ${mic.toFixed(1)} dB`,
      );
      if (remote < GONE_DB) problems.push(`${label}: the others' audio ${remote.toFixed(1)} dB`);
      if (mic < GONE_DB) problems.push(`${label}: the microphone ${mic.toFixed(1)} dB`);
    }
  }
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
  console.log('  ✓ muting the tab took nothing from the recording');
}

export const registration = {
  name: '119',
  // Beside the other scenario about the sound a recording holds (104).
  after: '104',
  scenario: scenarioTabMuted,
} satisfies ScenarioRegistration;
