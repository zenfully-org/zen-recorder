/**
 * E2e scenario 125, run against every provider's fixture page: the keyboard shortcut records the
 * meeting shown beside the tab the person is typing in, in a split view.
 *
 * Chrome and Firefox show two tabs side by side in one window (a split view), and only one of
 * them is the active tab: the one whose pane has the focus. Someone taking notes beside the call
 * has the notes active, and the shortcut, which acted on the active tab alone, did nothing there.
 * The scenario opens a notes page, puts it in a split view with the meeting (Chrome's
 * `tabs.createSplit` from the extension's service worker, Firefox's own `addTabSplitView` in the
 * browser window), leaves the notes active, and runs the shortcut twice: the first starts the
 * meeting's recording, the second stops it, and the file is saved. Firefox presses the real keys;
 * Chrome takes no key event the run sends to its shortcuts, so there the test build's probe runs
 * the command the browser would run.
 */

import { evaluateInChrome } from './evaluate-in-chrome';
import { findExtensionWorker } from './find-extension-worker';
import {
  builtManifest,
  currentRecordingId,
  E2E_BROWSER,
  listWebm,
  newRecordings,
  openMeeting,
  probe,
  sleep,
  waitFor,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { CAN_PRESS_SHORTCUTS, pressShortcut } from './press-shortcut';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

/** A page beside the call that no content script of the extension runs in. */
const NOTES_PAGE = 'data:text/html,<title>Notes</title><h1>Notes</h1>';

/** The meeting tab and the notes tab in one split view, the notes tab active. */
async function splitWithNotes(browser: ScenarioContext['browser'], url: string): Promise<string> {
  if (E2E_BROWSER === 'chrome') {
    const worker = await (await findExtensionWorker(browser)).worker();
    if (worker === null) throw new Error("the extension's service worker has no realm");
    // The extension sees the meeting's address only: the notes tab is found as the active one.
    return String(
      await worker.evaluate(`(async () => {
        const [notes] = await chrome.tabs.query({ active: true, currentWindow: true });
        const meeting = (await chrome.tabs.query({})).find((tab) => (tab.url ?? '').startsWith(${JSON.stringify(url)}));
        await chrome.tabs.createSplit([meeting.id, notes.id]);
        await chrome.tabs.update(notes.id, { active: true });
        const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
        const split = (await chrome.tabs.get(meeting.id)).splitViewId;
        return 'split view ' + split + ', the active tab ' + (active.id === notes.id ? 'the notes' : active.id);
      })()`),
    );
  }
  return String(
    await evaluateInChrome(
      browser,
      `(() => {
        const win = Services.wm.getMostRecentWindow('navigator:browser');
        const notes = win.gBrowser.selectedTab;
        const meeting = [...win.gBrowser.tabs].find((tab) =>
          tab.linkedBrowser.currentURI.spec.startsWith(${JSON.stringify(url)}));
        win.gBrowser.addTabSplitView([meeting, notes], { insertBefore: meeting, trigger: 'keyboard_shortcut' });
        win.gBrowser.selectedTab = notes;
        return 'split view ' + Boolean(meeting.splitview) + ', the active tab ' +
          (win.gBrowser.selectedTab === notes ? 'the notes' : win.gBrowser.selectedTab.label);
      })()`,
    ),
  );
}

export async function scenarioShortcutInSplitView({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(`▶ ${target.id} scenario 125: the shortcut records the meeting beside the notes`);
  const url = meetingUrl(target);
  const shortcut = builtManifest().commands['toggle-recording']?.suggested_key?.default;
  if (!shortcut) throw new Error('the built manifest has no toggle-recording shortcut');
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, url);
  const notes = await browser.newPage();
  await notes.goto(NOTES_PAGE);
  try {
    console.log(`  ${await splitWithNotes(browser, url)}`);
    const press = async () => {
      if (CAN_PRESS_SHORTCUTS) await pressShortcut(browser, shortcut);
      else await probe(page, 'shortcut:press');
    };
    await press();
    const id = await waitFor(
      `a recording started by the shortcut pressed beside the meeting (${shortcut})`,
      () => currentRecordingId(page),
      10_000,
    ).catch(() => {
      throw new Error(`the shortcut pressed in the notes beside the meeting started nothing`);
    });
    await waitForEveryTrack(page, id);
    await sleep(2_000);
    await press();
    await waitForFinalized(page, [id]);
    const files = await newRecordings(before);
    if (files.length !== 1) {
      throw new Error(`${files.length} files for the recording the shortcut started and stopped`);
    }
    console.log(`  started and stopped from the notes: ${files.length} file`);
  } finally {
    await notes.close();
    await page.close();
  }
}

export const registration = {
  name: '125',
  // After the popup scenarios: it leaves the browser with one more tab, closed again at its end.
  after: '124',
  scenario: scenarioShortcutInSplitView,
} satisfies ScenarioRegistration;
