/**
 * E2e scenario 113, run against every provider's fixture page: a recording that was running when
 * the browser was killed is saved, recovered, when the browser starts again moments later.
 *
 * A killed browser leaves its recording `recording` in the store: no page ended it, and the
 * background never heard that the tab was gone. The recovery pass of the next start saves it once
 * it counts as abandoned (`abandonedAfterMs` after its last chunk), and leaves it before that, as a
 * page might still feed it. The pass ran once, `recoveryDelayMs` after the start, so a browser
 * started again within seconds of the kill left the recording unsaved until some later start. The
 * scenario runs a browser of its own on a profile it keeps: it records, kills the browser's process,
 * starts it again at once, and wants the recording saved as recovered.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TEST_BUILD_TIMINGS as TIMINGS } from '@/wiring/test-build-timings';
import {
  currentRecordingId,
  EXTENSION_DIR,
  launch,
  listWebm,
  newRecordings,
  openMeeting,
  storedRecording,
  waitFor,
  waitForCompleteFile,
  waitForExtensionReady,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** From the kill: the recording abandoned, a pass to save it, and room for a slow machine. */
const RECOVERY_WAIT_MS = TIMINGS.abandonedAfterMs + TIMINGS.recoveryDelayMs + 30_000;

/** Starts a browser on `profileDir`, records, and kills the browser's process mid-recording. */
async function recordThenKill(profileDir: string, url: string): Promise<string> {
  const browser = await launch({ profileDir });
  await browser.installExtension(EXTENSION_DIR);
  await waitForExtensionReady(browser, url);
  const page = await openMeeting(browser, url);
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  const process = browser.process();
  if (!process) throw new Error('the browser has no process to kill');
  process.kill('SIGKILL');
  await waitFor(
    'the browser gone',
    async () => process.exitCode !== null || process.signalCode !== null,
    10_000,
  );
  return id;
}

export async function scenarioRecoveredAfterBrowserKill({
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 113: the browser is killed mid-recording and started again at once → the recording is saved, recovered`,
  );
  const url = meetingUrl(target);
  const profileDir = await mkdtemp(path.join(os.tmpdir(), 'zen-recorder-e2e-profile-'));
  try {
    const before = new Set(await listWebm());
    const id = await recordThenKill(profileDir, url);
    const killedAt = Date.now();
    const browser = await launch({ profileDir });
    try {
      await browser.installExtension(EXTENSION_DIR);
      await waitForExtensionReady(browser, url);
      const since = () => `${((Date.now() - killedAt) / 1000).toFixed(1)} s after the kill`;
      console.log(`  the extension started again ${since()}`);
      const found = await waitFor(
        `recording ${id} saved, recovered, within ${RECOVERY_WAIT_MS / 1000} s of the kill`,
        async () => (await newRecordings(before)).find((file) => file.includes('(recovered)')),
        RECOVERY_WAIT_MS - (Date.now() - killedAt),
      );
      const file = await waitForCompleteFile(found);
      console.log(`  ${path.basename(file)} saved ${since()}`);
      const page = await openMeeting(browser, url);
      const stored = await waitFor(
        `recording ${id} marked saved`,
        async () => {
          const recording = await storedRecording(page, id);
          return recording?.status === 'saved' ? recording : undefined;
        },
        20_000,
      );
      if (stored.recovered !== true) throw new Error(`${id} was saved but not as recovered`);
    } finally {
      await browser.close();
    }
  } finally {
    await rm(profileDir, { recursive: true, force: true });
  }
}

export const registration = {
  name: '113',
  // It runs a browser of its own, which it kills and starts again.
  after: '49',
  scenario: scenarioRecoveredAfterBrowserKill,
} satisfies ScenarioRegistration;
