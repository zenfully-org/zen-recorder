/**
 * E2e scenario 106, run against every provider's fixture page that draws its call in other
 * layouts (`FixtureTarget.callLayouts`, Teams'): a recording started on the pre-join screen goes
 * on into the call, whatever the call screen looks like, and the call still offers Record.
 *
 * Teams' pre-join screen names the meeting, so the card offers Record there. On a call screen the
 * provider did not know (the toolbar in the app's header, December 2026), joining looked like
 * leaving: the recording started on the pre-join screen stopped as `left-meeting` a moment after
 * the join, and the call itself offered no Record.
 *
 *   - Record on the pre-join screen, join, and once admitted the same recording still runs.
 *   - A Stop in the call leaves the card offering Record: the recorder still sees a meeting.
 *   - One file, from the Record to the Stop.
 *
 * Every check is made and reported before the scenario fails. Other providers skip it.
 */
import path from 'node:path';
import type { Page } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  describeWebm,
  inspectWebm,
  listWebm,
  openMeeting,
  overlayState,
  pressCardButton,
  sleep,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import type { FixtureTarget } from './targets';
import { meetingUrl } from './targets';
import { waitForCardShown } from './wait-for-card-shown';
import { waitForEveryTrack } from './wait-for-every-track';

/** The fixture admits the user from its lobby after a moment; the page is read once a second. */
const ADMITTED_WITHIN_MS = 20_000;
/** How long the call runs after the admission before the checks: a few of the page's readings. */
const IN_CALL_MS = 4_000;
/** The file may end up to this much short of the time from Record to Stop (the stop's flush). */
const DURATION_SLACK_S = 1.5;

const snapshotSchema = z.object({
  state: z.string(),
  admitted: z.boolean(),
  recordingId: z.string().nullable().optional(),
});

const readSnapshot = async (page: Page) =>
  snapshotSchema.safeParse(await page.evaluate(() => window.__zenRecorderPage?.snapshot() ?? null));

/** What the status card and the recorder say, for a check that failed. */
async function describeRecorder(page: Page): Promise<string> {
  const snapshot = await readSnapshot(page);
  const seen = snapshot.success ? JSON.stringify(snapshot.data) : 'no snapshot';
  return `the status card says ${(await overlayState(page)) ?? 'nothing'}; the recorder reads ${seen}`;
}

/** The meeting's address with the layout in its query. */
function layoutUrl(target: FixtureTarget, layout: string): string {
  const joiner = target.meetingPath.includes('?') ? '&' : '?';
  return meetingUrl(target, `${target.meetingPath}${joiner}layout=${layout}`);
}

/** True while the status card shows a button labelled `name`. */
const cardShows = (page: Page, name: string): Promise<boolean> =>
  page.evaluate((label) => {
    const buttons = window.__fixture.cardRoot()?.querySelectorAll<HTMLElement>('.zr-btn') ?? [];
    return [...buttons].some((button) => button.textContent === label && !button.hidden);
  }, name);

async function recordFromPreJoin(
  { browser, target }: ScenarioContext,
  name: string,
  problems: string[],
): Promise<void> {
  console.log(`  layout ${name}`);
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, layoutUrl(target, name));
  try {
    await waitForCardShown(page);
    const recordAt = Date.now();
    await pressCardButton(page, 'Record');
    const id = await waitFor('a recording id', () => currentRecordingId(page), 10_000);
    await waitForEveryTrack(page, id);
    await page.click('#start');
    const admitted = await waitFor(
      'the recorder reading the admission',
      async () => {
        const snapshot = await readSnapshot(page);
        return snapshot.success && snapshot.data.admitted;
      },
      ADMITTED_WITHIN_MS,
      () => describeRecorder(page),
    ).catch((error: unknown) => {
      problems.push(`${name}: ${String(error)}`);
      return false;
    });
    await sleep(IN_CALL_MS);
    const running = await currentRecordingId(page);
    console.log(
      `    admitted: ${admitted}; the recording started on the pre-join screen ${running === id ? 'still runs' : `ended (now ${running ?? 'none'})`}`,
    );
    if (running !== id) {
      problems.push(`${name}: joining ended the recording (${await describeRecorder(page)})`);
    }
    if (await cardShows(page, 'Stop')) await pressCardButton(page, 'Stop');
    const stopAt = Date.now();
    const offersRecord = await waitFor(
      'the card to offer Record in the call',
      () => cardShows(page, 'Record'),
      10_000,
    ).catch(() => false);
    console.log(`    the card offers Record in the call: ${offersRecord}`);
    if (!offersRecord) {
      problems.push(
        `${name}: the card offers no Record in the call (${await describeRecorder(page)})`,
      );
    }
    const file = await waitForNewRecording(before);
    const info = await inspectWebm(file);
    const wantS = (stopAt - recordAt) / 1000 - DURATION_SLACK_S;
    console.log(
      `    file: ${path.basename(file)} → ${describeWebm(info)} (Record to Stop: ${((stopAt - recordAt) / 1000).toFixed(1)} s)`,
    );
    if (info.durationS < wantS) {
      problems.push(
        `${name}: the file holds ${info.durationS.toFixed(1)} s, not the call (${wantS.toFixed(1)} s at least)`,
      );
    }
    await page.evaluate(() => window.__fixture.hangup());
  } finally {
    await page.close();
  }
}

export async function scenarioRecordFromPreJoin(context: ScenarioContext): Promise<void> {
  const { target } = context;
  const layouts = target.callLayouts ?? [];
  if (layouts.length === 0) {
    console.log(`▶ ${target.id} scenario 106: skipped (the fake page draws its call one way)`);
    return;
  }
  console.log(
    `▶ ${target.id} scenario 106: a recording started before joining goes on in the call`,
  );
  const problems: string[] = [];
  for (const { name } of layouts) await recordFromPreJoin(context, name, problems);
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '106',
  // Next to scenario 105: both join a call the service draws in a new way.
  after: '105',
  scenario: scenarioRecordFromPreJoin,
} satisfies ScenarioRegistration;
