/**
 * E2e scenario 124, run against every provider's fixture page: in Chrome, the popup opened from a
 * window as narrow as Chrome allows (500 px) shows all of itself, its heading on one line.
 *
 * Chrome gives an extension's popup at most its window's width less 132 px: 368 px in a 500 px
 * window, wherever the toolbar button sits. A popup whose page is wider is cut there and scrolls
 * sideways: at 400 px, Settings and the end of every line were out of sight. The scenario narrows
 * the meeting's window, opens the real popup (`action.openPopup()` from the extension's service
 * worker) and reads it where Chrome drew it. Firefox draws the popup as wide as its page asks
 * whatever the window (400 px in a 500 px window, Firefox 162), so the scenario skips there;
 * scenario 123 reads the popup's header in both browsers.
 */
import { chromeExtensionId } from '../build/get-browser-manifest';
import { findExtensionWorker } from './find-extension-worker';
import { E2E_BROWSER, openMeeting, sleep } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';

/** Chrome's narrowest window. */
const WINDOW_WIDTH = 500;

/** What the scenario reads of the popup Chrome drew. */
interface PopupFit {
  width: number;
  pageWidth: number;
  headerOverflow: number;
  headingLines: number;
}

export async function scenarioPopupNarrowWindow({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  if (E2E_BROWSER !== 'chrome') {
    console.log(
      `▶ ${target.id} scenario 124: skipped (Firefox does not narrow the popup to its window)`,
    );
    return;
  }
  console.log(`▶ ${target.id} scenario 124: the popup fits a ${WINDOW_WIDTH} px Chrome window`);
  const page = await openMeeting(browser, meetingUrl(target));
  const session = await page.createCDPSession();
  const { windowId, bounds } = await session.send('Browser.getWindowForTarget');
  try {
    if (bounds.windowState !== 'normal') {
      await session.send('Browser.setWindowBounds', {
        windowId,
        bounds: { windowState: 'normal' },
      });
    }
    await session.send('Browser.setWindowBounds', {
      windowId,
      bounds: { width: WINDOW_WIDTH, height: 800 },
    });
    await page.bringToFront();
    const worker = await (await findExtensionWorker(browser)).worker();
    if (worker === null) throw new Error("the extension's service worker has no worker to run in");
    const opened = await worker.evaluate(
      'chrome.action.openPopup().then(() => "opened", (error) => "refused: " + error.message)',
    );
    if (opened !== 'opened') throw new Error(`the popup did not open: ${String(opened)}`);
    const popupTarget = await browser.waitForTarget(
      (candidate) =>
        candidate.url().startsWith(`chrome-extension://${chromeExtensionId()}/popup.html`),
      { timeout: 10_000 },
    );
    const popup = await popupTarget.asPage();
    await popup.waitForSelector('header h1', { timeout: 10_000 });
    // The popup grows to its page, then Chrome cuts it to the room the window leaves.
    await sleep(1_000);
    const fit: PopupFit = await popup.evaluate(() => {
      const header = document.querySelector('header');
      const heading = header?.querySelector('h1');
      const words = document.createRange();
      if (heading) words.selectNodeContents(heading);
      const tops = new Set([...words.getClientRects()].map((rect) => Math.round(rect.top)));
      return {
        width: window.innerWidth,
        pageWidth: document.documentElement.scrollWidth,
        headerOverflow: header ? header.scrollWidth - header.clientWidth : 0,
        headingLines: tops.size,
      };
    });
    await popup.close();
    console.log(
      `  popup ${fit.width} px wide, its page ${fit.pageWidth} px; the header row ${fit.headerOverflow} px over; the heading on ${fit.headingLines} line(s)`,
    );
    const problems = [
      ...(fit.pageWidth <= fit.width
        ? []
        : [`the popup's page is ${fit.pageWidth} px wide in a ${fit.width} px popup`]),
      ...(fit.headerOverflow <= 0 ? [] : [`the header row is ${fit.headerOverflow} px too wide`]),
      ...(fit.headingLines === 1 ? [] : [`the heading takes ${fit.headingLines} lines, not 1`]),
    ];
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    const { width, height, windowState } = bounds;
    if (width !== undefined && height !== undefined) {
      await session.send('Browser.setWindowBounds', { windowId, bounds: { width, height } });
    }
    if (windowState !== undefined && windowState !== 'normal') {
      await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState } });
    }
    await page.close();
  }
}

export const registration = {
  name: '124',
  // Beside 123, the popup's heading: the same popup, read in a narrow window.
  after: '123',
  scenario: scenarioPopupNarrowWindow,
} satisfies ScenarioRegistration;
