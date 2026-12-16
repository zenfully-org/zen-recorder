/**
 * Scenario 122: a page the browser prerenders in the tab of a recording takes nothing from it.
 * Chrome prerenders the page it expects the person to open next, such as the address bar's
 * prediction while they type, in the tab that shows the page they are on, and runs the content
 * scripts there before the page shows. A prerendered page of the meeting's own site connected its
 * bridge from the recording's tab, and the background, which keeps one connection per tab, took it
 * for the tab's page: the toolbar badge lost the recording, the popup showed the prerendered page
 * ("Record now") and, once the prerender was thrown away, nothing for the tab, so neither the
 * popup nor the shortcut could reach the recording.
 *
 * It starts a recording on the meeting page and has the page name another meeting page of the same
 * service in its speculation rules, so Chrome prerenders that page in the tab. It wants Chrome to
 * prerender it (seen from a DevTools session on the browser, which leaves prerendering on), the
 * badge and the popup to show the recording while the prerender runs and after the rules are
 * removed and Chrome throws it away, and one whole file at the Stop. Firefox prerenders no page:
 * the scenario says so and checks nothing there.
 */
import path from 'node:path';
import type { Browser, Page } from 'puppeteer';
import { z } from 'zod';
import { withoutCardHandOver } from './hand-card-over-cdp';
import {
  currentRecordingId,
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  newRecordings,
  openMeeting,
  pressCardButtonWhenShown,
  probe,
  readBadge,
  sleep,
  waitFor,
  waitForCompleteFile,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

const RULES_ID = 'e2e-prerender-rules';
/** The badge's mark while a recording runs. */
const RECORDING_MARK = '●';
/** The bridge of a prerendered page starts at its document's start and connects within a second. */
const PRERENDERED_BRIDGE_MS = 3_000;

const popupSchema = z.object({ cards: z.array(z.string()) });
const targetEventSchema = z.object({
  targetInfo: z.object({ targetId: z.string(), subtype: z.string().optional(), url: z.string() }),
});
const destroyedSchema = z.object({ targetId: z.string() });

/** The prerenders Chrome runs for `url`, by target id, seen from a session on the browser. */
async function watchPrerenders(browser: Browser, url: string) {
  const running = new Set<string>();
  let ever = false;
  const session = await browser.target().createCDPSession();
  const onTarget = (event: unknown) => {
    const info = targetEventSchema.safeParse(event).data?.targetInfo;
    if (info?.subtype !== 'prerender' || info.url !== url) return;
    running.add(info.targetId);
    ever = true;
  };
  session.on('Target.targetCreated', onTarget);
  session.on('Target.targetInfoChanged', onTarget);
  session.on('Target.targetDestroyed', (event: unknown) => {
    const destroyed = destroyedSchema.safeParse(event).data;
    if (destroyed) running.delete(destroyed.targetId);
  });
  await session.send('Target.setDiscoverTargets', { discover: true });
  return {
    running: () => running.size > 0,
    ever: () => ever,
    stop: () => session.detach(),
  };
}

/**
 * Page code that names `url` in the page's speculation rules, so Chrome prerenders it at once. The
 * Teams page enforces Trusted Types, as Teams does, so the rules' text goes through a policy of
 * the scenario's own wherever the page has the API (TypeScript's DOM types do not list it: a
 * string).
 */
function nameForPrerender(url: string): string {
  const rules = JSON.stringify({
    prerender: [{ source: 'list', urls: [url], eagerness: 'immediate' }],
  });
  return `(() => {
    const script = document.createElement('script');
    script.type = 'speculationrules';
    script.id = ${JSON.stringify(RULES_ID)};
    const text = ${JSON.stringify(rules)};
    const policy = window.trustedTypes?.createPolicy('e2e-speculation-rules', { createScript: (s) => s });
    script.textContent = policy ? policy.createScript(text) : text;
    document.head.append(script);
  })()`;
}

/** What the toolbar badge and the popup show, and what is wrong with it for a recording tab. */
async function recordingShown(page: Page, when: string): Promise<string[]> {
  const badge = await readBadge(page);
  const { cards } = popupSchema.parse(await probe(page, 'popup:cards'));
  // The popup opens in a tab of its own: the meeting tab goes back to the front.
  await page.bringToFront();
  console.log(`  ${when}: badge "${badge.text}", popup ${JSON.stringify(cards)}`);
  return [
    ...(badge.text === RECORDING_MARK ? [] : [`${when}, the badge says "${badge.text}"`]),
    ...(cards.some((card) => card.includes('Recording') && card.includes('Stop'))
      ? []
      : [`${when}, the popup shows no recording: ${JSON.stringify(cards)}`]),
  ];
}

export async function scenarioPrerenderedInRecordingTab({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 122: a page prerendered in a recording's tab takes nothing from it`,
  );
  if (E2E_BROWSER !== 'chrome') {
    console.log('  skipped: Firefox prerenders no page');
    return;
  }
  const url = meetingUrl(target);
  const prerendered = `${url}${url.includes('?') ? '&' : '?'}prerendered`;
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, url);
  await page.click('#start');
  const id = await waitFor('a recording', () => currentRecordingId(page), 30_000);
  await waitForEveryTrack(page, id);
  const prerenders = await watchPrerenders(browser, prerendered);
  const problems = await withoutCardHandOver(page, async () => {
    await page.evaluate(nameForPrerender(prerendered));
    await waitFor(
      'Chrome to prerender the other meeting page',
      async () => prerenders.running(),
      15_000,
    );
    await sleep(PRERENDERED_BRIDGE_MS);
    const during = await recordingShown(page, 'while the prerender runs');
    await page.evaluate((rulesId) => document.getElementById(rulesId)?.remove(), RULES_ID);
    await waitFor('Chrome to throw the prerender away', async () => !prerenders.running(), 15_000);
    return [...during, ...(await recordingShown(page, 'once it was thrown away'))];
  });
  await prerenders.stop();
  if (!prerenders.ever())
    throw new Error('Chrome prerendered nothing: the scenario tested nothing');
  await pressCardButtonWhenShown(page, 'Stop');
  await waitForFinalized(page, [id]);
  const files = await newRecordings(before);
  for (const file of files) {
    const info = await inspectWebm(await waitForCompleteFile(file));
    console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
    if (info.tracks !== 2) problems.push(`the file lacks a track: ${describeWebm(info)}`);
  }
  if (files.length !== 1) problems.push(`${files.length} files for one recording`);
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
  console.log('  ✓ the recording tab kept its badge, its popup card and its file');
}

export const registration = {
  name: '122',
  // Beside the other scenario where a second document of the tab meets the bridge's Port (121).
  after: '121',
  scenario: scenarioPrerenderedInRecordingTab,
} satisfies ScenarioRegistration;
