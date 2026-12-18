/**
 * E2e scenario 134, run against every provider's fixture page in Chrome: Show file on a recording
 * whose file the person renamed opens the download folder and says why, instead of doing nothing.
 *
 * Chrome looks at the disk again when its download list is searched (at most every 10 s), marks a
 * download whose file is gone, and from then on its `downloads.show` does nothing at all for it,
 * without an error (Chromium's `DownloadItemImpl::CanShowInFolder`); chrome://downloads shows the
 * file as "Deleted". The scenario saves a recording, renames its file on disk, waits until Chrome's
 * list says the file is gone (the `downloads:list` probe), and presses Show file in the popup
 * (`popup:show-file`). A test build notes what Show file revealed instead of opening a file manager
 * (the `downloads:revealed` probe). The file gets its name back at the end.
 *
 * Firefox skips it: its `downloads.show` opens the folder a missing file was in
 * (`DownloadIntegration.showContainingDirectory`), and its extension API never looks at the disk
 * again after the download completed, so the list still says the file is there.
 */
import { rename } from 'node:fs/promises';
import { z } from 'zod';
import {
  currentRecordingId,
  E2E_BROWSER,
  listWebm,
  openMeeting,
  pressCardButton,
  probe,
  sleep,
  storedRecording,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const listSchema = z.object({
  downloads: z.array(z.object({ filename: z.string(), exists: z.boolean() })),
});
const rowSchema = z.object({ buttons: z.array(z.string()), failure: z.string() });
const revealedSchema = z.object({ revealed: z.array(z.string()) });

/** What the row says when the file is no longer where it was saved, up to the file's path. */
const MOVED =
  'Could not show the file: the file is no longer where it was saved (it was moved, renamed or ' +
  'deleted), so the download folder opened instead. It was saved as ';

export async function scenarioShowFileAfterMove({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 134: Show file on a recording whose file was renamed → the download folder, and why`,
  );
  if (E2E_BROWSER !== 'chrome') {
    console.log("  skipped: Firefox's Show file opens the folder a missing file was in");
    return;
  }
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  await sleep(2_000);
  await pressCardButton(page, 'Stop');
  await waitForNewRecording(before);
  const filename = await waitFor(
    'the recording saved',
    async () => {
      const stored = await storedRecording(page, id);
      return stored?.status === 'saved' ? stored.filename : undefined;
    },
    20_000,
  );
  const moved = filename.replace(/\.webm$/, ' (renamed).webm');
  await rename(filename, moved);
  try {
    await waitFor(
      "Chrome's download list to say the file is gone",
      async () => {
        const { downloads } = listSchema.parse(await probe(page, 'downloads:list'));
        return downloads.some((item) => item.filename === filename && !item.exists) || undefined;
      },
      30_000,
    );
    const revealedBefore = revealedSchema.parse(await probe(page, 'downloads:revealed')).revealed;
    const answer = await probe(page, 'popup:show-file');
    const row = rowSchema.safeParse(answer);
    if (!row.success) throw new Error(`popup:show-file probe: ${JSON.stringify(answer)}`);
    const failure = row.data.failure;
    const revealed = revealedSchema
      .parse(await probe(page, 'downloads:revealed'))
      .revealed.slice(revealedBefore.length);
    console.log(`  after Show file: ${failure === '' ? '(nothing shown)' : failure}`);
    console.log(`  Show file asked to show: ${revealed.join(', ') || 'nothing'}`);
    const problems = [
      ...(failure === `${MOVED}${filename}`
        ? []
        : [`Show file did not say why it could not show the file (${failure || 'nothing shown'})`]),
      ...(revealed.join() === '(the download folder)'
        ? []
        : [
            `Show file asked to show ${revealed.join(', ') || 'nothing'}, expected the download folder (Chrome shows nothing for a file it found gone)`,
          ]),
    ];
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await rename(moved, filename);
  }
  await page.close();
}

export const registration = {
  name: '134',
  // Beside scenario 45, Show file on a file the browser no longer lists.
  after: '45',
  scenario: scenarioShowFileAfterMove,
} satisfies ScenarioRegistration;
