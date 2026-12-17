/**
 * E2e scenario 126, run against every provider's fixture page: a browser in a time zone the tz
 * database renamed writes the zone's current name in the meeting notes.
 *
 * Chrome reports the zone it runs in by the name CLDR keeps for it, the tz database's old one for
 * a renamed zone (`Asia/Calcutta`, `Europe/Kiev`), and the notes wrote that. The database keeps the
 * old names only as links that some systems no longer install, so a reader there could not find
 * the zone of the notes; Firefox reports the current name. The scenario starts a browser of its own
 * in `Asia/Kolkata` (the time zone comes from the environment it starts in), records a few
 * seconds, and wants the notes' `timezone`, their data block's `recording.timeZone` and the
 * header line to name `Asia/Kolkata`, and the start written at +05:30.
 */
import {
  currentRecordingId,
  EXTENSION_DIR,
  launch,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButtonWhenShown,
  sleep,
  waitFor,
  waitForCompleteFile,
  waitForExtensionReady,
} from './harness';
import { waitForNotes } from './notes-files';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

/** A zone Chrome reports by its old name, `Asia/Calcutta`. */
const ZONE = 'Asia/Kolkata';

/** Starts the test browser in `zone`: it reads `TZ` from the environment it inherits. */
async function launchIn(zone: string): Promise<Awaited<ReturnType<typeof launch>>> {
  const before = process.env['TZ'];
  process.env['TZ'] = zone;
  try {
    return await launch();
  } finally {
    if (before === undefined) delete process.env['TZ'];
    else process.env['TZ'] = before;
  }
}

export async function scenarioRenamedTimeZone({ target }: ScenarioContext): Promise<void> {
  console.log(`▶ ${target.id} scenario 126: a browser in ${ZONE} → the notes name ${ZONE}`);
  const url = meetingUrl(target);
  const browser = await launchIn(ZONE);
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, url);
    const before = new Set(await listWebm());
    const page = await openMeeting(browser, url);
    const reported = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    await page.bringToFront();
    await page.click('#start');
    const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
    await waitForEveryTrack(page, id);
    await sleep(2_000);
    await pressCardButtonWhenShown(page, 'Stop');
    await waitForFinalized(page, [id]);
    const [file] = await newRecordings(before);
    if (!file) throw new Error(`recording ${id} saved no file`);
    const notes = await waitForNotes(await waitForCompleteFile(file));
    const zoneLine = notes.text.split('\n').find((line) => line.startsWith('timezone:'));
    const start = notes.text.split('\n').find((line) => line.startsWith('start:'));
    const header = notes.text
      .split('\n')
      .find((line) => line.includes(' to ') && line.includes('UTC'));
    console.log(`  the browser reports ${reported}; the notes: ${zoneLine}, ${start}`);
    const problems = [
      zoneLine === `timezone: "${ZONE}"` ? null : `the front matter says ${zoneLine}`,
      notes.document.recording.timeZone === ZONE
        ? null
        : `the data block says ${notes.document.recording.timeZone}`,
      header?.includes(`(${ZONE.replace('_', '\\_')}, UTC+05:30)`)
        ? null
        : `the header says ${header}`,
      start?.endsWith('+05:30"') ? null : `the start is ${start}`,
    ].filter((problem) => problem !== null);
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '126',
  // After 125: it starts a browser of its own, which leaves the run's browser as it was.
  after: '125',
  scenario: scenarioRenamedTimeZone,
} satisfies ScenarioRegistration;
