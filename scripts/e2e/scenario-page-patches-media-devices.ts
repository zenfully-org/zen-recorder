/**
 * E2e scenario 128, run against every provider's fixture page: the page patches
 * `MediaDevices.prototype.getUserMedia` and `getDisplayMedia` after the recorder's hooks are in →
 * the page's patches run, and the recording still has the microphone and the user's share.
 *
 * A browser keeps those methods on `MediaDevices.prototype`. The recorder's hooks defined theirs on
 * `navigator.mediaDevices` itself, which hides the prototype: a script that patched the prototype
 * later (another extension's microphone effect at `document_end`, a library the page loads) was
 * never called again, so installing the recorder silently turned the other off, and the page could
 * see the recorder's own properties there. Before joining, the page patches both methods on the
 * prototype and counts the calls; the user joins, shares a screen for 3 s and stops it; then the
 * page's patches must have run, `navigator.mediaDevices` must own neither method, the file must
 * hold the microphone's 1 kHz tone, and the notes must name the user's share.
 */
import { z } from 'zod';
import {
  currentRecordingId,
  describeWebm,
  inspectWebm,
  listWebm,
  openMeeting,
  pressCardButtonWhenShown,
  sleep,
  toneLevel,
  waitFor,
  waitForNewRecording,
} from './harness';
import { waitForNotes } from './notes-files';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** The fixtures' fake microphone. */
const MIC_TONE_HZ = 1000;
/** A level the microphone's tone is well above in a file that holds it (it reaches about -27). */
const HEARD_DBFS = -40;
/** The user, as the notes name them. */
const USER = 'p1';

/**
 * Patches both methods on `MediaDevices.prototype`, counting the calls in the page, and says
 * whether `navigator.mediaDevices` owns either. A string, so no helper the run's TypeScript
 * transform adds reaches the page.
 */
const PATCH_PROTOTYPE = `(() => {
  const calls = { getUserMedia: 0, getDisplayMedia: 0 };
  Reflect.set(window, '__prototypePatchCalls', calls);
  const prototype = MediaDevices.prototype;
  for (const name of Object.keys(calls)) {
    const original = prototype[name];
    prototype[name] = function (...args) {
      calls[name] += 1;
      return original.apply(this, args);
    };
  }
  return JSON.stringify({
    getUserMedia: Object.hasOwn(navigator.mediaDevices, 'getUserMedia'),
    getDisplayMedia: Object.hasOwn(navigator.mediaDevices, 'getDisplayMedia'),
  });
})()`;
const READ_CALLS = `JSON.stringify(Reflect.get(window, '__prototypePatchCalls') ?? null)`;

const methodsSchema = z.object({ getUserMedia: z.boolean(), getDisplayMedia: z.boolean() });
const callsSchema = z.object({ getUserMedia: z.number(), getDisplayMedia: z.number() });
const notesEventSchema = z.object({ type: z.string(), by: z.string().optional() });

export async function scenarioPagePatchesMediaDevices({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 128: the page patches getUserMedia and getDisplayMedia on the prototype → its patches run, and the recording keeps the microphone and the share`,
  );
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  try {
    const owned = methodsSchema.parse(JSON.parse(String(await page.evaluate(PATCH_PROTOTYPE))));
    await page.click('#start');
    const id = await waitFor('the recording', () => currentRecordingId(page), 20_000);
    await waitForEveryTrack(page, id);
    // A real click: the page may ask for a screen only inside one.
    await page.click('#share-screen');
    await waitFor('the share', () => page.evaluate(() => window.__fixture.sharingScreen()), 10_000);
    await sleep(3_000);
    await page.evaluate(() => window.__fixture.stopScreenShare());
    await sleep(1_000);
    const calls = callsSchema.parse(JSON.parse(String(await page.evaluate(READ_CALLS))));
    await pressCardButtonWhenShown(page, 'Stop');
    const file = await waitForNewRecording(before);
    const info = await inspectWebm(file);
    const mic = toneLevel(file, MIC_TONE_HZ, 1, Math.max(2, info.durationS - 1));
    const { document } = await waitForNotes(file);
    const events = z.array(notesEventSchema).parse(document.events);
    const shared = events.some((event) => event.type === 'share-started' && event.by === USER);
    console.log(
      `  ${describeWebm(info)}; microphone ${mic.toFixed(1)} dBFS; the page's patches ran ${JSON.stringify(calls)}; navigator.mediaDevices owned ${JSON.stringify(owned)} before them; the notes ${shared ? 'name' : 'do not name'} the user's share`,
    );
    const problems = [
      ...(owned.getUserMedia || owned.getDisplayMedia
        ? [`navigator.mediaDevices owns the recorder's hooks (${JSON.stringify(owned)})`]
        : []),
      ...(calls.getUserMedia === 0 ? ["the page's getUserMedia patch never ran"] : []),
      ...(calls.getDisplayMedia === 0 ? ["the page's getDisplayMedia patch never ran"] : []),
      ...(mic > HEARD_DBFS ? [] : [`the file holds no microphone (${mic.toFixed(1)} dBFS)`]),
      ...(shared ? [] : ["the notes do not name the user's share"]),
    ];
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await page.close();
  }
}

export const registration = {
  name: '128',
  after: '127',
  scenario: scenarioPagePatchesMediaDevices,
} satisfies ScenarioRegistration;
