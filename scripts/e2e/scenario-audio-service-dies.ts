/**
 * E2e scenario 137, run against every provider's fixture page, in Chrome only: Chrome's audio
 * service dies mid-recording.
 *
 * Chrome opens the microphone and plays every page's sound in a process of its own, the audio
 * service, and starts a new one only when a page opens audio again. A driver fault or Chrome's own
 * hang watchdog can end it. The page then loses its microphone (Chrome ends the track, with an
 * event) and its sound, and nothing comes back until the page opens them again. The recorder's own
 * audio opens no device, so its recording goes on. The status card and the popup said "not
 * detected yet" of the microphone that had just gone, as if none had ever been found.
 *
 * The scenario starts a browser of its own, records, kills the audio service (SIGKILL, the
 * process CDP's `SystemInfo.getProcessInfo` names `audio.mojom.AudioService`), and wants the card
 * and the popup to say the microphone is disconnected, and the recording to go on to the Stop in
 * one whole file. Firefox has no such process for a test to end: skipped there.
 */
import type { Browser, Page } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  E2E_BROWSER,
  EXTENSION_DIR,
  launch,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButtonWhenShown,
  probe,
  recordingStartedAt,
  sleep,
  trackEnds,
  waitFor,
  waitForCompleteFile,
  waitForExtensionReady,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

/** The popup shows the snapshot the background got last, which can be seconds behind the page's. */
const POPUP_WAIT_MS = 20_000;
/** How much shorter than the time recorded a track may end: the last chunk's span. */
const TRACK_SLACK_S = 1.5;

const processesSchema = z.object({
  processInfo: z.array(z.object({ type: z.string(), id: z.number().int() })),
});
const cardsSchema = z.object({ cards: z.array(z.string()) });

async function audioServicePid(browser: Browser): Promise<number> {
  const session = await browser.target().createCDPSession();
  try {
    const { processInfo } = processesSchema.parse(await session.send('SystemInfo.getProcessInfo'));
    const service = processInfo.find((one) => one.type === 'audio.mojom.AudioService');
    if (!service) {
      const types = processInfo.map((one) => one.type).join(', ');
      throw new Error(`Chrome runs no audio service of its own (processes: ${types})`);
    }
    return service.id;
  } finally {
    await session.detach();
  }
}

const cardMicrophone = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.__fixture.cardRoot()?.querySelector('.zr-mic')?.textContent ?? null);

export async function scenarioAudioServiceDies({ target }: ScenarioContext): Promise<void> {
  console.log(`▶ ${target.id} scenario 137: Chrome's audio service dies mid-recording`);
  if (E2E_BROWSER !== 'chrome') {
    console.log('  skipped (Firefox has no audio service process for a test to end)');
    return;
  }
  const url = meetingUrl(target);
  const browser = await launch();
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, url);
    const before = new Set(await listWebm());
    const page = await openMeeting(browser, url);
    await page.bringToFront();
    await page.click('#start');
    const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
    await waitForEveryTrack(page, id);
    const started = await recordingStartedAt(page);
    await sleep(2_000);
    const named = await cardMicrophone(page);
    console.log(`  the card's microphone before: ${JSON.stringify(named)}`);
    process.kill(await audioServicePid(browser), 'SIGKILL');
    console.log(`  killed the audio service ${((Date.now() - started) / 1000).toFixed(1)} s in`);
    const problems: string[] = [];
    const onCard = await waitFor(
      'the card to say the microphone is disconnected',
      async () => {
        const words = await cardMicrophone(page);
        return words === 'Disconnected' ? words : null;
      },
      10_000,
    ).catch(async () => `${await cardMicrophone(page)}`);
    console.log(`  the card's microphone after: ${JSON.stringify(onCard)}`);
    if (onCard !== 'Disconnected') problems.push(`the card says the microphone is "${onCard}"`);
    let cards: string[] = [];
    await waitFor(
      'the popup to say the microphone is disconnected',
      async () => {
        cards = cardsSchema.parse(await probe(page, 'popup:cards')).cards;
        return cards.some((card) => card.includes('mic: disconnected')) ? true : null;
      },
      POPUP_WAIT_MS,
    ).catch(() => problems.push(`the popup's cards say ${JSON.stringify(cards)}`));
    console.log(`  the popup: ${JSON.stringify(cards)}`);
    await page.bringToFront();
    await sleep(2_000);
    if ((await currentRecordingId(page)) !== id) problems.push('the recording did not go on');
    await pressCardButtonWhenShown(page, 'Stop');
    const recordedS = (Date.now() - started) / 1000;
    await waitForFinalized(page, [id]);
    const files = await newRecordings(before);
    const [file] = files;
    if (!file || files.length !== 1) throw new Error(`${files.length} files for one recording`);
    const ends = await trackEnds(await waitForCompleteFile(file));
    console.log(
      `  the file: audio to ${ends.audioS?.toFixed(2)} s, video to ${ends.videoS?.toFixed(2)} s, ~${recordedS.toFixed(1)} s recorded`,
    );
    for (const [track, endS] of [
      ['audio', ends.audioS],
      ['video', ends.videoS],
    ] as const)
      if (endS === null || endS < recordedS - TRACK_SLACK_S)
        problems.push(`the ${track} ends at ${endS} s of about ${recordedS.toFixed(1)} s`);
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '137',
  // After 136: it starts a browser of its own, so the audio service it ends is not the run's.
  after: '136',
  scenario: scenarioAudioServiceDies,
} satisfies ScenarioRegistration;
