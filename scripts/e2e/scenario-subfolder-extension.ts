/**
 * E2e scenario 65, run against every provider's fixture page: download subfolder settings a
 * browser's downloads API refuses as they are, and every save failed with them. Each recording is
 * still saved, in a folder the API takes, and the setting is put back afterwards.
 *
 *   - `meetings.local`: Firefox turns the extension into `.download` and refuses a path it would
 *     change. Saved in `meetings_local`.
 *   - `~/Recordings`, a home folder's way to a subfolder (`~ Recordings` once its slash is a
 *     space): Chrome refuses a folder that starts or ends with a tilde, and Firefox takes a path
 *     that starts with one for an absolute path. Saved in `Recordings`.
 */
import path from 'node:path';
import type { Page } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  describeWebm,
  expectEqual,
  inspectWebm,
  listWebm,
  openMeeting,
  pressCardButton,
  pressCardButtonWhenShown,
  probe,
  storedRecording,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const subfolderSchema = z.object({ downloadSubfolder: z.string() });

/** A subfolder setting a downloads API refuses as it is, and the folder the file goes to. */
const CASES = [
  { probe: 'settings:subfolder-local', setting: 'meetings.local', folder: 'meetings_local' },
  { probe: 'settings:subfolder-home', setting: '~/Recordings', folder: 'Recordings' },
] as const;

async function recordInto(
  page: Page,
  before: Set<string>,
  { probe: probeName, setting, folder: expected }: (typeof CASES)[number],
  start: () => Promise<unknown>,
): Promise<void> {
  const set = subfolderSchema.safeParse(await probe(page, probeName));
  if (!set.success || set.data.downloadSubfolder !== setting) {
    throw new Error(`could not set the download subfolder to "${setting}" through the debug probe`);
  }
  await start();
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  await pressCardButton(page, 'Stop');
  const recording = await waitFor(
    `${id} saved or failed`,
    async () => {
      const found = await storedRecording(page, id);
      return found?.status === 'saved' || found?.status === 'failed' ? found : null;
    },
    60_000,
  );
  const folder = recording.filename ? path.basename(path.dirname(recording.filename)) : '';
  console.log(
    `  "${setting}": ${id} ${recording.status}${recording.error ? ` (${recording.error})` : ''}${folder ? `, in ${folder}/` : ''}`,
  );
  expectEqual(recording.status, 'saved', `status of ${id}`);
  expectEqual(folder, expected, `the folder it was saved in for "${setting}"`);
  const file = await waitForNewRecording(before);
  console.log(
    `  file: ${folder}/${path.basename(file)} → ${describeWebm(await inspectWebm(file))}`,
  );
  before.add(file);
}

export async function scenarioSubfolderExtension({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 65: download subfolders a browser refuses as they are ("meetings.local", "~/Recordings") → each recording is saved`,
  );
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  try {
    const [local, home] = CASES;
    // The first recording starts as the call does; the second is Record's.
    await recordInto(page, before, local, () => page.click('#start'));
    await recordInto(page, before, home, () => pressCardButtonWhenShown(page, 'Record'));
  } finally {
    // The scenarios after this one save into the default folder.
    await probe(page, 'settings:subfolder-default');
    await page.close();
  }
}

export const registration = {
  name: '65',
  after: '11',
  scenario: scenarioSubfolderExtension,
} satisfies ScenarioRegistration;
