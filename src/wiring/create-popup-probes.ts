/**
 * Test builds: the diagnostics probes that open the extension's own pages (the popup's, the
 * Options page) and press their buttons. The test browser may not open or drive these pages, and
 * a Chrome service worker cannot reach their windows (it has no `extension.getViews`), so the
 * background opens the page in a tab and asks it, with `runtime.sendMessage`, to run the probe
 * against its own window (`serve-page-probes.ts`). Covered by the e2e run.
 */
import { browser } from '#imports';
import type { RecordingManager } from '@/lib/background/create-recording-manager';
import { getProviderCatalog } from '@/lib/providers/get-provider-catalog';

/** What `servePageProbes` runs in the page. */
type PageProbe =
  | { pageProbe: 'cards' }
  | { pageProbe: 'recording-row'; label: string | null }
  | { pageProbe: 'grant-access' }
  | { pageProbe: 'freeze'; count: number }
  | { pageProbe: 'press-card'; index: number }
  | { pageProbe: 'press-diagnostics' }
  | { pageProbe: 'footer' }
  | { pageProbe: 'text' }
  | { pageProbe: 'header' }
  | { pageProbe: 'switches' }
  | { pageProbe: 'cut-text' }
  | { pageProbe: 'control-names' };

type ExtensionPage = 'popup' | 'options';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Calls `read` every 250 ms until it returns something, at most `attempts` times. */
async function poll<T>(read: () => T | null, attempts: number): Promise<T | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = read();
    if (value !== null) return value;
    await sleep(250);
  }
  return null;
}

/**
 * Asks the open extension page `page` to run `probe`, until it answers: a page just opened has no
 * listener yet, and the browser then rejects the message (Chrome) or answers nothing (Firefox).
 */
async function askPage(page: ExtensionPage, probe: PageProbe): Promise<unknown> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const answer: unknown = await browser.runtime
      .sendMessage({ page, probe })
      .catch(() => undefined);
    if (answer !== undefined && answer !== null) return answer;
    await sleep(250);
  }
  return { error: `the ${page} page did not answer` };
}

const isFailure = (answer: unknown): boolean =>
  typeof answer === 'object' && answer !== null && 'error' in answer;

/** Opens the extension page `page` in a tab of its own, asks it `probe`, and closes the tab. */
async function askInNewTab(page: ExtensionPage, probe: PageProbe): Promise<unknown> {
  const tab = await browser.tabs.create({
    url: browser.runtime.getURL(`/${page}.html`),
    active: false,
  });
  try {
    return await askPage(page, probe);
  } finally {
    if (tab.id !== undefined) await browser.tabs.remove(tab.id);
  }
}

/**
 * Takes the meeting services' own sites out of the extension's permissions, so the popup shows its
 * access banner. The fixture pages run on localhost and never need them.
 */
async function removeProviderAccess(): Promise<unknown> {
  const origins = getProviderCatalog().flatMap((provider) => provider.origins);
  return { removed: await browser.permissions.remove({ origins }) };
}

interface OpenPopup {
  tabId: number | undefined;
  /** The meeting tabs the popup showed when it was frozen, in the order of its cards. */
  tabIds: number[];
}

/** The newest recording's row of a popup in a new tab, its button `label` pressed first. */
const askRecordingRow = (label: string | null) =>
  askInNewTab('popup', { pageProbe: 'recording-row', label });

export function createPopupProbes(
  manager: Pick<RecordingManager, 'tabs'>,
): Record<string, () => Promise<unknown>> {
  let open: OpenPopup | null = null;
  return {
    // Show file in the newest recording's row of the popup, and what the row says then.
    'popup:show-file': () => askRecordingRow('Show file'),
    'popup:recording-row': () => askRecordingRow(null),
    // The popup's heading: how many lines it takes, and whether its header row fits the popup.
    'popup:header': () => askInNewTab('popup', { pageProbe: 'header' }),
    // Every text the popup cuts with an ellipsis: how much of it shows, and 10 characters' width.
    'popup:cut-text': () => askInNewTab('popup', { pageProbe: 'cut-text' }),
    'popup:retry-save': () => askRecordingRow('Retry save'),
    // The text of the popup's cards: a meeting tab's card says what the recorder is doing there.
    // With them, every mark of theirs that says what it means on hover, and whether it is an icon.
    'popup:cards': () => askInNewTab('popup', { pageProbe: 'cards' }),
    // Presses Grant access in the popup's banner, and returns what the banner says within 3 s
    // and what the page left unhandled.
    'popup:press-grant-access': () => askInNewTab('popup', { pageProbe: 'grant-access' }),
    // The lines of the Options page's footer.
    'options:footer': () => askInNewTab('options', { pageProbe: 'footer' }),
    // The Options page's text, once it shows its title.
    'options:text': () => askInNewTab('options', { pageProbe: 'text' }),
    // The Options page's switches: on or off, and the colours of their tracks and thumbs.
    'options:switches': () => askInNewTab('options', { pageProbe: 'switches' }),
    // Every control of the Settings page with the name a screen reader gives it, and its description.
    'options:control-names': () => askInNewTab('options', { pageProbe: 'control-names' }),
    // Opens the popup once it shows a card for every meeting tab, and stops its refresh timers,
    // so its cards stay as they were: a click on one then comes before the next refresh would.
    'popup:open-frozen': async () => {
      const tab = await browser.tabs.create({
        url: browser.runtime.getURL('/popup.html'),
        active: false,
      });
      const count = await poll(() => manager.tabs().length || null, 40);
      if (count === null) return { error: 'the popup showed no card for every meeting tab' };
      const tabIds = manager.tabs().map((t) => t.tabId);
      const answer = await askPage('popup', { pageProbe: 'freeze', count });
      if (!isFailure(answer)) open = { tabId: tab.id, tabIds };
      return answer;
    },
    // Once the background has lost a meeting tab whose card the frozen popup still shows, presses
    // that card's first button, and returns what the popup says within 3 s.
    'popup:press-lost-tab-command': async () => {
      const popup = open;
      if (!popup) return { error: 'no popup is open (popup:open-frozen)' };
      const index = await poll(() => {
        const connected = new Set(manager.tabs().map((t) => t.tabId));
        const lost = popup.tabIds.findIndex((tabId) => !connected.has(tabId));
        return lost === -1 ? null : lost;
      }, 40);
      if (index === null) return { error: 'no meeting tab went away' };
      return askPage('popup', { pageProbe: 'press-card', index });
    },
    // Presses Diagnostics and returns the button's label and what the popup says within 3 s.
    'popup:press-diagnostics': async () => {
      if (!open) return { error: 'no popup is open (popup:open-frozen)' };
      return askPage('popup', { pageProbe: 'press-diagnostics' });
    },
    'permissions:remove-providers': removeProviderAccess,
    'popup:close': async () => {
      const tabId = open?.tabId;
      open = null;
      if (tabId !== undefined) await browser.tabs.remove(tabId);
      return { closed: tabId !== undefined };
    },
  };
}
