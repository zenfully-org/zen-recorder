/**
 * Scenario 121: a meeting page restored from the browser's back/forward cache records. Chrome
 * keeps a page with open extension Ports in that cache and closes the Ports on the way in, telling
 * only the background: on the page's side the bridge's Port took messages as before and nobody
 * answered them, so a recording started in the restored page stored no chunk at all, and no file
 * was ever saved. The services send their pages `no-store`, which keeps them out of the cache
 * today; the fake page is asked for as cacheable (`fixtureCacheControl`) so the cache keeps it.
 *
 * It opens the meeting page, waits until the page knows whether it can encode video (Firefox
 * freezes that check when the page leaves while it runs, and the page then records audio only:
 * a page a person leaves is one that loaded), leaves it for a page of another site, comes back
 * with Back, and wants the page restored from the cache (in Chrome, unless the page itself keeps
 * it out; Firefox may load it again, which is said), then the call to start a recording there
 * whose every track is stored, a Stop, and one whole file.
 */
import path from 'node:path';
import type { Page } from 'puppeteer';
import {
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  newRecordings,
  openMeeting,
  overlayState,
  PORT,
  pageDiagnostics,
  pressCardButtonWhenShown,
  sleep,
  waitFor,
  waitForCompleteFile,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

/** Another site than the meeting page's (`localhost`), so the browser swaps its page for it. */
const OTHER_SITE = `http://127.0.0.1:${PORT}/csp-reports`;
const MARK = 'kept by the back/forward cache';
/**
 * A reason of the page's own that keeps it out of Chrome's cache, which the scenario cannot
 * change: the fake Teams page holds a live canvas track before the call, as Teams holds the camera
 * preview. Any other reason (the page sent `no-store`, say) means the scenario tested nothing.
 */
const KEPT_OUT_BY_PAGE = /^PageSupportNeeded: LiveMediaStreamTrack$/;

/** Chrome's reasons for not restoring the page from its cache, once it did not. */
async function watchCacheMisses(page: Page): Promise<string[]> {
  const reasons: string[] = [];
  if (E2E_BROWSER !== 'chrome') return reasons;
  const cdp = await page.createCDPSession();
  await cdp.send('Page.enable');
  cdp.on('Page.backForwardCacheNotUsed', (event) => {
    for (const { type, reason } of event.notRestoredExplanations)
      reasons.push(`${type}: ${reason}`);
  });
  return reasons;
}

export async function scenarioRestoredFromBackForwardCache({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 121: a meeting page restored from the back/forward cache records`,
  );
  const meeting = meetingUrl(target);
  const url = `${meeting}${meeting.includes('?') ? '&' : '?'}cacheable`;
  const before = new Set(await listWebm());
  const openedAt = Date.now();
  const page = await openMeeting(browser, url);
  // A person leaves a page that is ready. Firefox freezes a video encoder check still running,
  // and the restored page then records audio only: a bug of its own.
  await waitFor(
    'the page to know whether it can encode video',
    async () =>
      (await pageDiagnostics(page, openedAt)).some((line) => line.includes('video probe:')),
    15_000,
  );
  const misses = await watchCacheMisses(page);
  await page.evaluate(`window.__zenCacheMark = ${JSON.stringify(MARK)}`);
  await page.goto(OTHER_SITE);
  await sleep(1_000);
  // Not `page.goBack()`: a page the cache restores fires no load event, which Puppeteer waits for
  // over WebDriver BiDi (Firefox) until it times out.
  await page.evaluate('history.back()');
  const restored =
    (await waitFor(
      'the meeting page back',
      () =>
        page
          .evaluate(`window.__fixture ? (window.__zenCacheMark ?? 'loaded again') : null`)
          .catch(() => null),
      15_000,
    )) === MARK;
  if (restored) console.log('  the page came back from the back/forward cache');
  else if (E2E_BROWSER === 'chrome' && !misses.some((reason) => KEPT_OUT_BY_PAGE.test(reason)))
    throw new Error(
      `Chrome loaded the page again instead: ${misses.join('; ') || 'no reason given'}`,
    );
  else
    console.log(`  the page was loaded again: ${misses.join('; ') || 'the cache did not keep it'}`);
  await waitFor('the card back', () => overlayState(page), 15_000);
  await page.click('#start');
  const id = await waitFor('a recording', () => currentRecordingId(page), 30_000);
  // The step a dead Port never passed: the store holds a sample of every track.
  await waitForEveryTrack(page, id);
  await sleep(4_000);
  await pressCardButtonWhenShown(page, 'Stop');
  await waitForFinalized(page, [id]);
  const files = await newRecordings(before);
  if (files.length !== 1) throw new Error(`${files.length} files for one recording`);
  for (const file of files) {
    const info = await inspectWebm(await waitForCompleteFile(file));
    console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
    if (info.tracks !== 2 || info.video === null)
      throw new Error(`the file lacks a track: ${describeWebm(info)}`);
  }
  await page.close();
  console.log('  ✓ the page restored from the cache recorded a whole file');
}

export const registration = {
  name: '121',
  // Beside the other scenario where the bridge's Port goes away under a live page (116).
  after: '116',
  scenario: scenarioRestoredFromBackForwardCache,
} satisfies ScenarioRegistration;
