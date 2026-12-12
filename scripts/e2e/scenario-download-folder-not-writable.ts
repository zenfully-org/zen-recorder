/**
 * E2e scenario 117, run against every provider's fixture page: the browser cannot write into the
 * download folder when a recording is saved, because a file stands where the extension's subfolder
 * goes (as a person's own file named like it would, or a folder the browser cannot create).
 *
 *   - Chrome starts the download and interrupts it with `FILE_FAILED`; Firefox refuses to start it
 *     with its generic "An unexpected error occurred", since creating the folder failed.
 *   - Either way the recording is stored as failed with words that name the download folder and
 *     say to Retry save, the popup's row says so and offers Retry save, the tab's error toast and
 *     Diagnostics say so too.
 *   - With the file gone, Retry save saves the recording: one file.
 *
 * The subfolder is put back as it was whatever happens, since the rest of the run saves there.
 */
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from 'puppeteer';
import { z } from 'zod';
import {
  backgroundDiagnostics,
  currentRecordingId,
  DOWNLOAD_DIR,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButton,
  probe,
  sleep,
  storedRecording,
  toastsOf,
  waitFor,
  watchToasts,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const rowSchema = z.object({ text: z.string(), buttons: z.array(z.string()) });

/** The folder the extension saves into, under its default subfolder setting. */
const SUBFOLDER = path.join(DOWNLOAD_DIR, 'zen-recorder');
/** Where the subfolder waits while a file stands in its place. */
const ASIDE = `${SUBFOLDER}-while-scenario-117-runs`;
/** What every word about the failure must name, for the person to know what to mend. */
const NAMES_THE_FOLDER = 'download folder';

/** Puts a file where the subfolder goes; returns what puts the subfolder back. */
function standFileInFolderPlace(): () => void {
  mkdirSync(DOWNLOAD_DIR, { recursive: true });
  rmSync(ASIDE, { force: true });
  const moved = existsSync(SUBFOLDER);
  if (moved) renameSync(SUBFOLDER, ASIDE);
  writeFileSync(SUBFOLDER, 'a file where the subfolder goes\n');
  return () => {
    rmSync(SUBFOLDER, { force: true });
    if (moved) renameSync(ASIDE, SUBFOLDER);
  };
}

const statusOf = async (page: Page, id: string) => (await storedRecording(page, id))?.status;

async function readRow(page: Page, name: 'popup:recording-row' | 'popup:retry-save') {
  const answer = await probe(page, name);
  const row = rowSchema.safeParse(answer);
  if (!row.success) throw new Error(`${name} probe: ${JSON.stringify(answer)}`);
  return row.data;
}

/** What the failure left in the store, the popup, the tab and Diagnostics; one line per problem. */
async function checkFailureWords(page: Page, id: string): Promise<string[]> {
  const error = (await storedRecording(page, id))?.error ?? '';
  console.log(`  ${id}: failed (${error})`);
  const row = await readRow(page, 'popup:recording-row');
  console.log(`  the popup's row: "${row.text}", buttons: ${row.buttons.join(', ') || 'none'}`);
  const toast = await waitFor(
    'an error toast',
    async () => (await toastsOf(page)).find((shown) => shown.kind === 'error') ?? null,
    10_000,
  ).catch(() => null);
  console.log(`  the tab's toast: ${toast?.text ?? 'none'}`);
  const lines = (await backgroundDiagnostics(page)).filter((line) => line.includes(id));
  const failedLine = lines.find((line) => line.includes('failed'));
  console.log(`  Diagnostics: ${failedLine ?? 'no line says the save failed'}`);
  const says = (where: string, text: string | undefined) =>
    text?.includes(NAMES_THE_FOLDER) && text.includes('Retry save')
      ? []
      : [`${where} does not name the download folder and Retry save: ${text ?? 'nothing'}`];
  return [
    ...says('the stored failure', error),
    ...says("the popup's row", row.text),
    ...(row.buttons.includes('Retry save') ? [] : [`the row offers ${row.buttons.join(', ')}`]),
    ...says("the tab's toast", toast?.text),
    ...says('Diagnostics', failedLine),
  ];
}

export async function scenarioDownloadFolderNotWritable({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 117: the download folder cannot be written at the save → the failure names it, in every place, and Retry save saves once it is mended`,
  );
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  await watchToasts(page);
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  await sleep(2_000);
  const putBack = standFileInFolderPlace();
  let problems: string[];
  try {
    await pressCardButton(page, 'Stop');
    await waitFor(
      'the recording stored as failed',
      async () => ((await statusOf(page, id)) === 'failed' ? true : null),
      30_000,
    );
    problems = await checkFailureWords(page, id);
  } finally {
    putBack();
  }
  await readRow(page, 'popup:retry-save');
  await waitFor(
    'the recording saved on Retry save',
    async () => ((await statusOf(page, id)) === 'saved' ? true : null),
    30_000,
  );
  const files = await newRecordings(before);
  console.log(`  saved on Retry save: ${files.map((file) => path.basename(file)).join(', ')}`);
  if (files.length !== 1) problems.push(`${files.length} new files, not one`);
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '117',
  // Beside the other scenario about a save the browser does not make (109).
  after: '109',
  scenario: scenarioDownloadFolderNotWritable,
} satisfies ScenarioRegistration;
