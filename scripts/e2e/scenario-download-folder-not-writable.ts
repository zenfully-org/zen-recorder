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
import { checkFailedSave } from './check-failed-save';
import {
  currentRecordingId,
  DOWNLOAD_DIR,
  listWebm,
  openMeeting,
  sleep,
  waitFor,
  watchToasts,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** The folder the extension saves into, under its default subfolder setting. */
const SUBFOLDER = path.join(DOWNLOAD_DIR, 'zen-recorder');
/** Where the subfolder waits while a file stands in its place. */
const ASIDE = `${SUBFOLDER}-while-scenario-117-runs`;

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
  const problems = await checkFailedSave(page, id, {
    cause: 'download folder',
    mend: standFileInFolderPlace(),
    before,
  });
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '117',
  // Beside the other scenario about a save the browser does not make (109).
  after: '109',
  scenario: scenarioDownloadFolderNotWritable,
} satisfies ScenarioRegistration;
