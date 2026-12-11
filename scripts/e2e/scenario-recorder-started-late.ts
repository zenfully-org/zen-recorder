/**
 * E2e scenario 110, run against every provider's fixture page: the add-on arrives in a call that
 * is already running.
 *
 * Installed (or enabled, or allowed on the site) while a meeting tab is open, the add-on puts its
 * scripts into that tab after the page loaded. The page opened its microphone and its call before
 * the recorder's hooks were there, so the recorder could not hear them: its card said "Ready to
 * record", Record recorded the video with digital silence, and the call's end went unnoticed.
 *
 * The scenario runs a browser of its own, joins the call before installing the add-on, and wants
 * the status card in that tab to say the tab needs a reload, with no Record button, the page to
 * record nothing and Diagnostics to say why. Then it reloads the tab, joins again, and wants the
 * call recorded with the microphone (1 kHz) and the other participant (440 Hz) in the file.
 */
import path from 'node:path';
import type { Browser, Page } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  describeWebm,
  EXTENSION_DIR,
  inspectWebm,
  launch,
  listWebm,
  meanVolume,
  pageDiagnostics,
  pressCardButton,
  sleep,
  toneLevel,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** The fake microphone plays a 1 kHz tone; the fixtures' remote participants send 440 Hz. */
const MIC_TONE_HZ = 1000;
const REMOTE_TONE_HZ = 440;
/** Both tones are recorded far louder than this; a missing source is below -90 dBFS. */
const TONE_FLOOR_DB = -40;
/** A new profile opens the extension's storage slowly on a busy machine (`waitForExtensionReady`). */
const CARD_MS = 60_000;
/** How long the scenario watches the tab for a recording that should not start. */
const WATCH_MS = 5_000;

const snapshotSchema = z.object({ state: z.string(), reloadNeeded: z.boolean().optional() });

const readSnapshot = async (page: Page) =>
  snapshotSchema.nullable().parse(
    await page.evaluate(() => {
      const snapshot = window.__zenRecorderPage?.snapshot();
      return snapshot ? JSON.parse(JSON.stringify(snapshot)) : null;
    }),
  );

/** What the status card shows: its text and the buttons it offers. */
const readCard = (page: Page) =>
  page.evaluate(() => {
    const root = window.__fixture.cardRoot();
    const buttons = [...(root?.querySelectorAll<HTMLElement>('.zr-btn') ?? [])]
      .filter((button) => !button.hidden)
      .map((button) => button.textContent ?? '');
    return { text: window.__fixture.overlayState()?.text ?? '', buttons };
  });

async function openWithoutTheAddOn(browser: Browser, url: string): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await waitFor(
    'fixture api',
    () => page.evaluate(() => typeof window.__fixture === 'object'),
    10_000,
  );
  await page.click('#start');
  // The page joins, opens its microphone and its call, and someone talks: all before the add-on.
  await sleep(4_000);
  return page;
}

/** The tab open before the install: what its card, its page and Diagnostics say. */
async function checkLateTab(page: Page, since: number): Promise<string[]> {
  await waitFor(
    'the status card in the tab that was open before the install',
    () => page.evaluate(() => window.__fixture.overlayState()?.state !== undefined),
    CARD_MS,
  );
  await sleep(WATCH_MS);
  const card = await readCard(page);
  const snapshot = await readSnapshot(page);
  const lines = await pageDiagnostics(page, since);
  console.log(`  card: ${card.text} (buttons ${JSON.stringify(card.buttons)})`);
  console.log(`  page: ${JSON.stringify(snapshot)}`);
  return [
    ...(card.text.includes('Reload needed') ? [] : ['the card does not say to reload the tab']),
    ...(card.buttons.includes('Record') ? ['the card offers Record'] : []),
    ...(snapshot?.reloadNeeded === true ? [] : ['the page does not say it needs a reload']),
    ...(snapshot?.state === 'idle' ? [] : [`the page is ${snapshot?.state ?? 'not running'}`]),
    ...(lines.some((line) => line.includes('started after this page loaded'))
      ? []
      : ['Diagnostics do not say the recorder started after the page loaded']),
  ];
}

/** After a reload and a new join, the call records with its sound. */
async function recordAfterReload(page: Page, url: string): Promise<string[]> {
  const before = new Set(await listWebm());
  await page.goto(url, { waitUntil: 'load' });
  await waitFor(
    'the status card after the reload',
    () => page.evaluate(() => window.__fixture.overlayState()?.state !== undefined),
    CARD_MS,
  );
  await page.click('#start');
  const id = await waitFor('a recording after the reload', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  await sleep(3_000);
  await pressCardButton(page, 'Stop');
  const file = await waitForNewRecording(before);
  const info = await inspectWebm(file);
  const to = info.durationS - 0.5;
  const mic = toneLevel(file, MIC_TONE_HZ, 1, to);
  const remote = toneLevel(file, REMOTE_TONE_HZ, 1, to);
  console.log(`  after the reload: ${path.basename(file)} → ${describeWebm(info)}`);
  console.log(
    `  microphone ${mic.toFixed(1)} dBFS, the other participant ${remote.toFixed(1)} dBFS, mean ${meanVolume(file, 1, to)} dB`,
  );
  return [
    ...(mic > TONE_FLOOR_DB ? [] : [`the microphone is silent in the file: ${mic} dBFS`]),
    ...(remote > TONE_FLOOR_DB ? [] : [`the other participant is silent: ${remote} dBFS`]),
  ];
}

export async function scenarioRecorderStartedLate({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 110: the add-on arrives in a call already running → the card says to reload the tab, nothing records; after a reload the call records with its sound`,
  );
  const url = meetingUrl(target);
  const browser = await launch();
  try {
    const page = await openWithoutTheAddOn(browser, url);
    const since = Date.now();
    await browser.installExtension(EXTENSION_DIR);
    const late = await checkLateTab(page, since);
    if (late.length > 0) throw new Error(late.join('; '));
    const reloaded = await recordAfterReload(page, url);
    if (reloaded.length > 0) throw new Error(reloaded.join('; '));
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '110',
  // It runs a browser of its own, without the add-on until the call has begun.
  after: '79',
  scenario: scenarioRecorderStartedLate,
} satisfies ScenarioRegistration;
