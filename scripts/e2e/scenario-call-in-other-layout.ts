/**
 * E2e scenario 105, run against every provider's fixture page that draws its call in other
 * layouts (`FixtureTarget.callLayouts`, Teams'): a call records whatever the service's call UI
 * looks like.
 *
 * Teams redrew its call UI in December 2026: the toolbar moved out of the call screen into the
 * app's header, and the microphone and People buttons say their state with other attributes. A
 * provider that looked for the hang-up button inside the call screen saw no call, and nothing
 * recorded, not even on a click, with nothing in Diagnostics to say why.
 *
 *   - A layout the provider knows: the call records on its own once someone else is in it, the
 *     recorder counts the people from the page (a join moves the count), and Diagnostics say
 *     nothing about the screen.
 *   - A layout with none of the markers the provider knows: the call records all the same, by its
 *     media, and Diagnostics say once that the screen is unknown.
 *   - Each hang-up saves one file with audio and video.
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
  pageDiagnostics,
  sleep,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import type { FixtureTarget } from './targets';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** The Diagnostics line of a call recognized by its media alone. */
const LINE = /in a call on a screen this version does not know/;
/** The page is read once a second: a call must start recording within a few. */
const START_WITHIN_MS = 20_000;

const snapshotSchema = z.object({
  state: z.string(),
  admitted: z.boolean(),
  others: z.number().optional(),
});

const readSnapshot = async (page: Page) =>
  snapshotSchema.safeParse(await page.evaluate(() => window.__zenRecorderPage?.snapshot() ?? null));

/** What the status card and the recorder say, for a wait that timed out. */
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

async function recordInLayout(
  { browser, target }: ScenarioContext,
  { name, known }: { name: string; known: boolean },
  problems: string[],
): Promise<void> {
  console.log(`  layout ${name} (${known ? 'known' : 'unknown'} to the provider)`);
  const before = new Set(await listWebm());
  const since = Date.now();
  const page = await openMeeting(browser, layoutUrl(target, name));
  try {
    await page.click('#start');
    const started = await waitFor(
      'recording on its own once in the call',
      async () => (await overlayState(page)) === 'recording',
      START_WITHIN_MS,
      () => describeRecorder(page),
    ).catch((error: unknown) => {
      problems.push(`${name}: ${String(error)}`);
      return false;
    });
    if (!started) return;
    const id = await waitFor('a recording id', () => currentRecordingId(page), 10_000);
    await waitForEveryTrack(page, id);
    if (known) {
      await page.evaluate(() => window.__fixture.addParticipant({ name: 'Bea', camera: false }));
      const counted = await waitFor(
        'the recorder counting two others',
        async () => {
          const snapshot = await readSnapshot(page);
          return snapshot.success && snapshot.data.others === 2;
        },
        5_000,
        () => describeRecorder(page),
      ).catch(() => false);
      console.log(`    counts the join from the page: ${counted}`);
      if (!counted) problems.push(`${name}: the recorder did not count the join from the page`);
    }
    await sleep(2_000);
    const lines = (await pageDiagnostics(page, since)).filter((line) => LINE.test(line));
    for (const line of lines) console.log(`    diagnostics: ${line}`);
    if (lines.length !== (known ? 0 : 1)) {
      problems.push(`${name}: ${lines.length} Diagnostics lines about an unknown screen`);
    }
    await page.evaluate(() => window.__fixture.hangup());
    const file = await waitForNewRecording(before);
    const info = await inspectWebm(file);
    console.log(`    file: ${path.basename(file)} → ${describeWebm(info)}`);
    if (info.tracks !== 2 || info.video === null) problems.push(`${name}: the file lacks a track`);
  } finally {
    await page.close();
  }
}

export async function scenarioCallInOtherLayout(context: ScenarioContext): Promise<void> {
  const { target } = context;
  const layouts = target.callLayouts ?? [];
  if (layouts.length === 0) {
    console.log(`▶ ${target.id} scenario 105: skipped (the fake page draws its call one way)`);
    return;
  }
  console.log(`▶ ${target.id} scenario 105: a call records whatever its layout`);
  const problems: string[] = [];
  for (const layout of layouts) await recordInLayout(context, layout, problems);
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '105',
  // Next to scenario 100: both record a call the service shows in a new way.
  after: '100',
  scenario: scenarioCallInOtherLayout,
} satisfies ScenarioRegistration;
