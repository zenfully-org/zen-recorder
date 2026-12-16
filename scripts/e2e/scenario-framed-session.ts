/**
 * E2e scenario 107, run against every provider's fixture page that shows a meeting in a frame of
 * another page (`FixtureTarget.framedSession`, a Zoom Events session): the meeting records in its
 * frame, by itself, as anywhere else.
 *
 * Zoom Events shows a session's meeting in a frame of its lobby, Zoom's Meeting SDK drawing the web
 * client's call screen at `/e/sessionView/<event id>?sessionId=<session id>`. The recorder ran in
 * a page's top frame only and knew a Zoom meeting by its number in the web client's address, so a
 * webinar watched there recorded nothing, not even on Record, and Diagnostics said nothing.
 *
 *   - The frame is on another site than the lobby, as Zoom's SDK page is: a browser runs it in a
 *     process of its own (in Chrome a target of its own, whose card the run reaches apart).
 *   - The lobby has no recorder of its own: a tab has one, the frame's.
 *   - The user joins as a webinar's attendee (no participant counter): the recording starts on
 *     its own, and the recorder reads the session's id and title.
 *   - Leaving saves one file named after the session, with video and audio, and its notes name the
 *     session's id and title, and no link.
 *
 * Other providers skip it.
 */
import path from 'node:path';
import type { Browser, Frame, Page } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  describeWebm,
  expectEqual,
  inspectWebm,
  listWebm,
  overlayState,
  sleep,
  waitFor,
  waitForNewRecording,
} from './harness';
import { waitForNotes } from './notes-files';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** What the recorder reads of the meeting, from its snapshot. */
const meetingSchema = z.object({ meetingCode: z.string().nullable(), title: z.string() });

/** The fixture admits the user from its "Joining Meeting…" state after a moment. */
const RECORDING_WITHIN_MS = 20_000;
/** The lobby loads its frame at once; the frame's bridge mounts the card once it read settings. */
const FRAME_READY_MS = 10_000;

async function readMeeting(frame: Frame): Promise<z.infer<typeof meetingSchema> | null> {
  const parsed = meetingSchema.safeParse(
    await frame.evaluate(() => window.__zenRecorderPage?.snapshot() ?? null),
  );
  return parsed.success ? parsed.data : null;
}

/** What the frame's status card and recorder say, for a wait that timed out. */
async function describeFrame(frame: Frame): Promise<string> {
  const meeting = await readMeeting(frame);
  const seen = meeting
    ? `meeting id ${JSON.stringify(meeting.meetingCode)}, title ${JSON.stringify(meeting.title)}`
    : 'no snapshot';
  return `the frame's status card says ${(await overlayState(frame)) ?? 'nothing'}; its recorder reads ${seen}`;
}

/** Opens the lobby and returns it with the session's frame once that frame's card shows a state. */
async function openLobby(browser: Browser, url: string): Promise<{ page: Page; frame: Frame }> {
  const page = await browser.newPage();
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('zen-recorder') || text.includes('[fixture]'))
      console.log(`  [page] ${text}`);
  });
  await page.goto(url, { waitUntil: 'load' });
  const frame = await page.waitForFrame((f) => f.url().includes('/e/sessionView/'), {
    timeout: FRAME_READY_MS,
  });
  await waitFor(
    "the session frame's status card",
    () => frame.evaluate(() => window.__fixture?.overlayState()?.state !== undefined),
    FRAME_READY_MS,
    () => describeFrame(frame),
  );
  return { page, frame };
}

/**
 * The file's name less its extension and the `(n)` a browser adds to a name already taken
 * (Firefox writes `X(1)`, Chrome `X (1)`) ends with the meeting's title.
 */
function expectNamedAfter(file: string, title: string): void {
  const stem = path.basename(file).replace(/(?: ?\(\d+\))?\.webm$/, '');
  if (!stem.endsWith(`_${title}`)) {
    throw new Error(`expected the file to be named after "${title}", got ${path.basename(file)}`);
  }
}

export async function scenarioFramedSession({ browser, target }: ScenarioContext): Promise<void> {
  const { framedSession } = target;
  if (!framedSession) {
    console.log(`▶ ${target.id} scenario 107: skipped (the service shows no meeting in a frame)`);
    return;
  }
  const { meetingId, title } = framedSession;
  console.log(`▶ ${target.id} scenario 107: a session shown in a frame of its lobby records`);
  const before = new Set(await listWebm());
  const { page, frame } = await openLobby(browser, meetingUrl(target, framedSession.lobbyPath));
  try {
    const lobby = await page.evaluate(() => ({
      recorder: window.__zenRecorderPage !== undefined,
      card: document.querySelector('zen-recorder-overlay') !== null,
    }));
    const lobbySite = new URL(page.url()).hostname;
    const frameSite = new URL(frame.url()).hostname;
    if (lobbySite === frameSite) {
      throw new Error(`the session frame is on the lobby's own site (${frameSite}), unlike Zoom's`);
    }
    console.log(`  the lobby at ${lobbySite}, its session frame at ${frameSite}`);
    expectEqual(lobby.recorder, false, 'a recorder in the lobby itself');
    expectEqual(lobby.card, false, 'a status card in the lobby itself');
    console.log('  the lobby has no recorder; its session frame has one');
    await frame.click('#start');
    await waitFor(
      'recording in the session frame',
      async () => (await overlayState(frame)) === 'recording',
      RECORDING_WITHIN_MS,
      () => describeFrame(frame),
    );
    const meeting = await readMeeting(frame);
    expectEqual(meeting?.meetingCode, meetingId, 'meeting id the recorder reads');
    expectEqual(meeting?.title, title, 'meeting title the recorder reads');
    console.log(`  recording on its own, the meeting read as ${meetingId} "${title}"`);
    const id = await waitFor('a recording id', () => currentRecordingId(frame), 10_000);
    await waitForEveryTrack(frame, id);
    await sleep(2_000);
    await frame.evaluate(() => window.__fixture.hangup());
    const file = await waitForNewRecording(before);
    const info = await inspectWebm(file);
    console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
    expectNamedAfter(file, title);
    expectEqual(info.tracks, 2, 'tracks in the file');
    expectEqual(info.video !== null, true, 'a video track in the file');
    const notes = (await waitForNotes(file)).document.meeting;
    console.log(`  notes: ${notes.service} ${notes.id} "${notes.title}" ${notes.url}`);
    expectEqual(notes.id, meetingId, 'meeting id in the notes');
    expectEqual(notes.title, title, 'meeting title in the notes');
    expectEqual(notes.url, null, 'meeting link in the notes');
  } finally {
    await page.close();
  }
}

export const registration = {
  name: '107',
  // Next to scenario 100: both record a meeting the service shows somewhere new.
  after: '100',
  scenario: scenarioFramedSession,
} satisfies ScenarioRegistration;
