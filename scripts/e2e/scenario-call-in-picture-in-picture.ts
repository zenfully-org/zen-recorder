/**
 * E2e scenario 118, Chrome only, on a fake page that models it (`FixtureTarget.pictureInPicture`,
 * Meet's): a call the page shows in a picture-in-picture window records, with its video.
 *
 * Meet in Chrome can show its call in a Document Picture-in-Picture window: its "Open
 * picture-in-picture", and Chrome's automatic one when the person switches tabs. The tiles move
 * into that window, the call controls and the people badge stay on the page, and the page says the
 * call is in another window. The recorder read the page alone, so with the window open:
 *   - the call read as not admitted (Meet's admission needs a tile): a call put there while the
 *     person waited alone did not record once someone joined;
 *   - the file showed "No video tiles", one frame a second, for as long as the window was open.
 *   - once the window closed, the tiles it had held drew one frame a second for the rest of the
 *     recording, now and then: Chrome never runs a video's frame callbacks again once the window
 *     closed with one scheduled, and the recorder counted the tile as still.
 * The fake Meet page moves its tiles into such a window as Meet does. Joined alone, the window
 * opened, someone joins: the recording must start; 6 s with the window open, 3 s after it closed,
 * then the window opened again mid-recording, as Chrome's automatic one does, 3 s, and closed, 3 s,
 * Stop. The card must count the tiles each time, and each span of the file must hold the frames the
 * recorder aimed for (`judgeFrameSpan`). Every problem is collected, so a failing run names them
 * all: when the recording does not start, the scenario presses Record and goes on.
 *
 * Firefox has no Document Picture-in-Picture; other services' fake pages do not model it.
 */
import path from 'node:path';
import type { Page } from 'puppeteer';
import { readVideoTimeline } from '../bench/read-video-timeline';
import {
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  openMeeting,
  overlayState,
  pressCardButton,
  recordingStarted,
  recordingStartedAt,
  sampleVideoStats,
  sleep,
  waitFor,
  waitForNewRecording,
} from './harness';
import { judgeFrameSpan, type VideoStatsSample } from './judge-frame-span';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

declare module './harness' {
  interface FixtureApi {
    /**
     * Shows the call in a Document Picture-in-Picture window, as Meet's "Open picture-in-picture"
     * does: the tiles move there, the page says the call is in another window. Needs the page's
     * user activation (`page.evaluate` gives it).
     */
    openPictureInPicture(): Promise<void>;
    /** Closes the window: the tiles come back to the page. */
    closePictureInPicture(): void;
    pictureInPictureOpen(): boolean;
  }
}

/** How soon a recording must start once someone joins: the page's 1 s tick and the card's update. */
const START_WITHIN_MS = 10_000;

async function sleepAndSample(page: Page, ms: number): Promise<VideoStatsSample> {
  await sleep(ms);
  return sampleVideoStats(page);
}

const cardText = async (page: Page): Promise<string> =>
  (await page.evaluate(() => window.__fixture.overlayState()?.text)) ?? 'no card';

/** The card counts the tiles the page shows, wherever it shows them. */
async function checkCardTiles(page: Page, when: string, problems: string[]): Promise<void> {
  const shown = await page.evaluate(() => window.__fixture.tileCount());
  const text = await cardText(page);
  const expected = `${shown} tile${shown === 1 ? '' : 's'}`;
  console.log(`  ${when}: the page shows ${shown} tiles, the card says "${text}"`);
  if (!text.includes(expected))
    problems.push(`${when}, the card says "${text}", not "${expected}"`);
}

async function openWindow(page: Page): Promise<void> {
  await page.evaluate(() => window.__fixture.openPictureInPicture());
  await waitFor(
    'the call in the picture-in-picture window',
    () => page.evaluate(() => window.__fixture.pictureInPictureOpen()),
    10_000,
  );
}

async function closeWindow(page: Page): Promise<void> {
  await page.evaluate(() => window.__fixture.closePictureInPicture());
  await waitFor(
    'the tiles back on the page',
    async () => !(await page.evaluate(() => window.__fixture.pictureInPictureOpen())),
    10_000,
  );
}

/** The video stats at the start and at the end of `ms`. */
async function span(
  page: Page,
  ms: number,
): Promise<{ from: VideoStatsSample; to: VideoStatsSample }> {
  return { from: await sampleVideoStats(page), to: await sleepAndSample(page, ms) };
}

/** Waits for the card to record; false when it did not within `ms`. */
async function startsRecording(page: Page, ms: number): Promise<boolean> {
  return waitFor('recording', async () => (await overlayState(page)) === 'recording', ms).then(
    () => true,
    () => false,
  );
}

export async function scenarioCallInPictureInPicture({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  if (E2E_BROWSER !== 'chrome' || !target.pictureInPicture) {
    const why =
      E2E_BROWSER === 'chrome'
        ? 'the fake page shows no call in a picture-in-picture window'
        : 'only Chrome has Document Picture-in-Picture';
    console.log(`▶ ${target.id} scenario 118: skipped (${why})`);
    return;
  }
  console.log(
    `▶ ${target.id} scenario 118: the call shown in a picture-in-picture window records, with its video`,
  );
  const problems: string[] = [];
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  try {
    await page.evaluate(() => window.__fixture.emptySlots?.());
    await page.click('#start');
    await waitFor(
      'the status card waiting in the call, alone',
      async () => (await overlayState(page)) === 'waiting',
      20_000,
    );
    await openWindow(page);
    await sleep(2_000);
    console.log(`  picture-in-picture open; the card says "${await cardText(page)}"`);
    await page.evaluate(() => window.__fixture.addParticipant({ name: 'Ana', camera: true }));
    if (await startsRecording(page, START_WITHIN_MS)) {
      console.log('  recording once someone joined');
    } else {
      problems.push(
        `no recording ${START_WITHIN_MS / 1000} s after someone joined the call in the window: the card says "${await cardText(page)}"`,
      );
      await pressCardButton(page, 'Record');
      await waitFor('recording on Record', () => startsRecording(page, 1_000), 10_000);
    }
    const id = await waitFor('a recording id', () => currentRecordingId(page), 10_000);
    await waitForEveryTrack(page, id);
    await waitFor('encoder started', () => recordingStarted(page), 20_000);
    const startedAt = await recordingStartedAt(page);
    const spans: Record<string, { from: VideoStatsSample; to: VideoStatsSample }> = {};
    spans['the window open'] = await span(page, 6_000);
    await checkCardTiles(page, 'with the window open', problems);
    await closeWindow(page);
    spans['the window closed'] = await span(page, 3_000);
    await checkCardTiles(page, 'with the window closed', problems);
    await openWindow(page);
    spans['the window opened mid-recording'] = await span(page, 3_000);
    await checkCardTiles(page, 'with the window opened mid-recording', problems);
    await closeWindow(page);
    spans['the window closed again'] = await span(page, 3_000);
    await checkCardTiles(page, 'with the window closed again', problems);
    await pressCardButton(page, 'Stop');
    const file = await waitForNewRecording(before);
    const info = await inspectWebm(file);
    console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
    const frameTimes = (await readVideoTimeline(file, info.bytes)).frames.map((frame) => frame.t);
    for (const [label, stats] of Object.entries(spans)) {
      const verdict = judgeFrameSpan({ label, ...stats, startedAt, frameTimes });
      console.log(`  frames: ${verdict.summary}`);
      if (verdict.verdict === 'stalled') problems.push(`too few video frames: ${verdict.summary}`);
    }
  } finally {
    await page.close();
  }
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '118',
  // Beside scenario 112: both want the tiles' video wherever the page shows them.
  after: '112',
  scenario: scenarioCallInPictureInPicture,
} satisfies ScenarioRegistration;
