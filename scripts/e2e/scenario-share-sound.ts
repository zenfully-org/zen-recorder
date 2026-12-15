/**
 * Scenario 120 (Chrome only): the user presents a tab with its sound mid-recording, as Chrome
 * offers ("Also share tab audio"), on Meet, Zoom and Teams alike. The others hear the tab, so the
 * recording takes it too: 6 s before the share, 8 s sharing, 6 s after the share stopped, then
 * Stop. The test build's stand-in screen shares a tab whose sound is a 660 Hz tone. It wants one
 * whole file, the tone while the share lasts and not before or after it, and the others (440 Hz)
 * and the microphone (1 kHz) throughout. Before, a share's sound never reached the recording.
 * Firefox shares no sound with a screen.
 */
import path from 'node:path';
import {
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButton,
  recordingStartedAt,
  sleep,
  toneLevel,
  waitFor,
  waitForCompleteFile,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

const SHARED_HZ = 660;
const REMOTE_HZ = 440;
const MIC_HZ = 1000;
const SHARED_MS = 8_000;
const APART_MS = 6_000;
/** A tone this quiet in a span is gone; the fake media play the others near −13 dB, the microphone −27. */
const GONE_DB = -50;
/**
 * The shared tab plays its tone near −20 dB. Without it, the others' 440 Hz leaves about −50 dB in
 * the tone's band, so the tab's is heard above −35 dB and gone below −45 dB.
 */
const SHARED_DB = -35;
const NOT_SHARED_DB = -45;

declare global {
  interface Window {
    /** The share the scenario started, to stop it as the page's own Stop presenting does. */
    __sharedWithSound?: MediaStream;
  }
}

/** What is wrong with the sound of `file` from `span[0]` to `span[1]` s: says the levels. */
function judgeSpan(file: string, label: string, span: [number, number], shared: boolean): string[] {
  const [from, to] = span;
  const tab = toneLevel(file, SHARED_HZ, from, to);
  const remote = toneLevel(file, REMOTE_HZ, from, to);
  const mic = toneLevel(file, MIC_HZ, from, to);
  console.log(
    `    ${label} ${from.toFixed(1)}-${to.toFixed(1)} s: the shared tab ${tab.toFixed(1)} dB, the others ${remote.toFixed(1)} dB, the microphone ${mic.toFixed(1)} dB`,
  );
  const problems: string[] = [];
  if (shared && tab < SHARED_DB)
    problems.push(`${label}: the shared tab's sound ${tab.toFixed(1)} dB`);
  if (!shared && tab > NOT_SHARED_DB)
    problems.push(`${label}: a shared tab's sound ${tab.toFixed(1)} dB`);
  if (remote < GONE_DB) problems.push(`${label}: the others' audio ${remote.toFixed(1)} dB`);
  if (mic < GONE_DB) problems.push(`${label}: the microphone ${mic.toFixed(1)} dB`);
  return problems;
}

export async function scenarioShareSound({ browser, target }: ScenarioContext): Promise<void> {
  if (E2E_BROWSER !== 'chrome') {
    console.log(`▶ ${target.id} scenario 120: skipped (Firefox shares no sound with a screen)`);
    return;
  }
  console.log(`▶ ${target.id} scenario 120: the user presents a tab with its sound mid-recording`);
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  const problems: string[] = [];
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  const startedAt = await recordingStartedAt(page);
  const at = () => (Date.now() - startedAt) / 1000;
  await sleep(APART_MS);
  const sharedFrom = at();
  // `page.evaluate` runs with the page's user activation, which a share needs.
  const tracks = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    window.__sharedWithSound = stream;
    return stream.getTracks().map((track) => track.kind);
  });
  console.log(`  shared at ${sharedFrom.toFixed(1)} s: ${tracks.join(', ')}`);
  if (!tracks.includes('audio')) throw new Error(`the share has no sound: ${tracks.join(', ')}`);
  await sleep(SHARED_MS);
  const sharedTo = at();
  await page.evaluate(() => {
    for (const track of window.__sharedWithSound?.getTracks() ?? []) track.stop();
  });
  console.log(`  share stopped at ${sharedTo.toFixed(1)} s`);
  await sleep(APART_MS);
  await pressCardButton(page, 'Stop');
  const recorded = at();
  await waitForFinalized(page, [id]);
  const files = await newRecordings(before);
  if (files.length !== 1) problems.push(`${files.length} files for one recording`);
  for (const file of files) {
    const info = await inspectWebm(await waitForCompleteFile(file));
    console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
    const spans: [string, number, number, boolean][] = [
      ['before the share', 2, sharedFrom - 0.5, false],
      ['sharing', sharedFrom + 0.5, sharedTo - 0.5, true],
      ['after the share', sharedTo + 0.5, recorded - 0.5, false],
    ];
    for (const [label, from, to, shared] of spans) {
      problems.push(...judgeSpan(file, label, [from, to], shared));
    }
  }
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
  console.log("  ✓ the shared tab's sound is in the recording while the share lasts");
}

export const registration = {
  name: '120',
  // Beside the other scenarios about the sound a recording holds (104, 119).
  after: '119',
  scenario: scenarioShareSound,
} satisfies ScenarioRegistration;
