/**
 * E2e scenario 111, run against every provider's fixture page: the person grants the add-on a
 * site it was not allowed on while a meeting tab on that site is open.
 *
 * Chrome lets the person withhold an extension's access to its sites (the extension's site
 * access, "On click"), and Firefox lets them take a site's permission away (`about:addons`,
 * Permissions). A meeting tab opened then gets none of the add-on's scripts. When the person
 * grants access again, the open tab must get them, as it does at an install, so its status card
 * says the tab needs a reload; before, Chrome left that tab without a card until the person
 * reloaded it, and nothing said why nothing recorded.
 *
 * The scenario runs a browser of its own, withholds the add-on's access to the fixture's site,
 * joins a call, grants the access back, and wants the card in that tab to say "Reload needed".
 * After a reload, the call records.
 */
import type { Browser, Page } from 'puppeteer';
import { getAddOnId } from '../../src/lib/get-add-on-id';
import { evaluateInChrome } from './evaluate-in-chrome';
import {
  currentRecordingId,
  E2E_BROWSER,
  EXTENSION_DIR,
  launch,
  sleep,
  waitFor,
  waitForExtensionReady,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { readCardButtons } from './read-card-buttons';
import { readStatusCard } from './read-status-card';
import { meetingUrl } from './targets';

/** The fixture's sites, which a test build's content scripts match. */
const FIXTURE_ORIGINS = ['http://localhost/*', 'http://127.0.0.1/*'];
/** A new profile opens the extension's storage slowly on a busy machine (`waitForExtensionReady`). */
const CARD_MS = 60_000;

/** Chrome's site access for the extension: withheld (`ON_CLICK`) or granted (`ON_ALL_SITES`). */
async function setChromeSiteAccess(browser: Browser, hostAccess: string): Promise<void> {
  const worker = await browser.waitForTarget(
    (target) =>
      target.type() === 'service_worker' && target.url().startsWith('chrome-extension://'),
  );
  const settings = await browser.newPage();
  try {
    await settings.goto('chrome://extensions');
    const result = await settings.evaluate(
      async (extensionId, access) => {
        const api: unknown = Reflect.get(
          Object(Reflect.get(globalThis, 'chrome')),
          'developerPrivate',
        );
        const update: unknown = Reflect.get(Object(api), 'updateExtensionConfiguration');
        if (typeof update !== 'function') return 'chrome://extensions offers no developerPrivate';
        await Reflect.apply(update, api, [{ extensionId, hostAccess: access }]);
        return null;
      },
      new URL(worker.url()).host,
      hostAccess,
    );
    if (result !== null) throw new Error(result);
  } finally {
    await settings.close();
  }
}

/** Firefox's permission for the fixture's sites, as `about:addons` takes it away or gives it. */
async function setFirefoxSiteAccess(browser: Browser, granted: boolean): Promise<void> {
  await evaluateInChrome(
    browser,
    `(async () => {
      const { ExtensionPermissions } = ChromeUtils.importESModule(
        'resource://gre/modules/ExtensionPermissions.sys.mjs',
      );
      const id = ${JSON.stringify(getAddOnId())};
      const permissions = { origins: ${JSON.stringify(FIXTURE_ORIGINS)}, permissions: [] };
      const { extension } = WebExtensionPolicy.getByID(id);
      await ExtensionPermissions.${granted ? 'add' : 'remove'}(id, permissions, extension);
    })()`,
  );
}

const setSiteAccess = (browser: Browser, granted: boolean): Promise<void> =>
  E2E_BROWSER === 'chrome'
    ? setChromeSiteAccess(browser, granted ? 'ON_ALL_SITES' : 'ON_CLICK')
    : setFirefoxSiteAccess(browser, granted);

const cardState = (page: Page) =>
  page.evaluate(() => window.__fixture.overlayState()?.state ?? null);

async function joinWithoutAccess(browser: Browser, url: string): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await waitFor(
    'the fixture page',
    () => page.evaluate(() => typeof window.__fixture === 'object'),
    10_000,
  );
  await page.click('#start');
  await sleep(3_000);
  const state = await cardState(page);
  if (state !== null) {
    throw new Error(`the tab shows a status card (${state}) on a site the add-on may not use`);
  }
  return page;
}

export async function scenarioSiteAccessGranted({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 111: access to the meeting's site granted with the tab open → its card says to reload it; after a reload the call records`,
  );
  const url = meetingUrl(target);
  const browser = await launch();
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, url);
    await setSiteAccess(browser, false);
    const page = await joinWithoutAccess(browser, url);
    await setSiteAccess(browser, true);
    await waitFor(
      'the status card in the tab open while access was withheld',
      async () => (await cardState(page)) !== null,
      CARD_MS,
    );
    await sleep(2_000);
    const card = await readStatusCard(page);
    const buttons = await readCardButtons(page);
    console.log(
      `  after the grant: ${card.status}, ${card.alert} (buttons ${JSON.stringify(buttons)})`,
    );
    if (card.alert !== 'Reload needed' || buttons.includes('Record')) {
      throw new Error(`the card does not say to reload the tab: ${card.status}, ${card.alert}`);
    }
    await page.goto(url, { waitUntil: 'load' });
    await waitFor(
      'the status card after the reload',
      async () => (await cardState(page)) !== null,
      CARD_MS,
    );
    await page.click('#start');
    const id = await waitFor(
      'a recording after the reload',
      () => currentRecordingId(page),
      20_000,
    );
    console.log(`  after the reload: recording ${id}`);
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '111',
  // It runs a browser of its own, with the add-on's access to the fixture's site withheld.
  after: '110',
  scenario: scenarioSiteAccessGranted,
} satisfies ScenarioRegistration;
