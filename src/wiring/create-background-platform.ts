/**
 * The background's side of the platform (`getPlatform`): where object URLs for downloads come
 * from, whether long work keeps the background alive, how a tab's Port messages are read, and who
 * puts the content scripts into the tabs open at an install or an update. Firefox does all four
 * itself; Chrome's service worker gets an offscreen document, a keep-alive, the decoder of the
 * bytes its JSON-only Port carries, and puts the content scripts in after an update and once the
 * extension is turned on again. On both, the background puts them into the open tabs of a site the
 * person grants again.
 */
import { browser, MatchPattern, type ScriptPublicPath } from '#imports';
import { claimExtensionStart } from '@/lib/background/claim-extension-start';
import { createKeepAlive, type KeepAlive } from '@/lib/background/create-keep-alive';
import {
  createOffscreenObjectUrls,
  type ObjectUrls,
  OFFSCREEN_PATH,
} from '@/lib/background/create-offscreen-object-urls';
import { injectContentScripts } from '@/lib/background/inject-content-scripts';
import { decodePortMessage } from '@/lib/messaging/decode-port-message';
import type { Platform } from '@/lib/platform/get-platform';
import { parseContentScripts } from '@/lib/protocol/parse-content-scripts';

export interface BackgroundPlatform {
  objectUrls: ObjectUrls;
  keepAlive: KeepAlive;
  /** Reads a tab's Port message (`RecordingManagerDeps.decode`), where the Port needs it. */
  decode?: (raw: unknown) => unknown;
  /** Whether the finalize builds a file from its chunks' bytes (`FinalizeDeps.copyChunks`). */
  copyChunks: boolean;
  /**
   * Listens for an install, an update, the extension turned on again and a site granted again, and
   * puts the content scripts into the open tabs the browser leaves without them; `connected` names
   * the tabs whose bridge is connected, which keep theirs.
   */
  watchOpenTabs: (connected: () => readonly number[], warn: Warn) => void;
}

/** A warning for Diagnostics, with what failed. */
type Warn = (message: string, detail?: unknown) => void;

/**
 * A script of the extension, as WXT names one: its path from the extension's root with a leading
 * slash (the manifest writes it without).
 */
const isScriptPath = (path: string): path is ScriptPublicPath => /^\/[\w./-]+\.js$/.test(path);

const scriptPaths = (files: readonly string[]): ScriptPublicPath[] =>
  files.map((file) => `/${file}`).filter(isScriptPath);

/** Whether one of `patterns` takes `url`. */
const takes = (patterns: readonly string[], url: string): boolean =>
  patterns.some((pattern) => new MatchPattern(pattern).includes(url));

/**
 * The open tabs one of `matches` takes, by their own address: `tabs.query` ignores `url` for an
 * address the extension may not read (site access withheld in Chrome's settings), and then lists
 * every tab, another service's among them. With `granted`, only the tabs one of those takes too.
 */
async function tabsMatching(
  matches: string[],
  granted: readonly string[] = ['<all_urls>'],
): Promise<number[]> {
  return (await browser.tabs.query({ url: matches }))
    .flatMap(({ id, url }) => (id === undefined || url === undefined ? [] : [{ id, url }]))
    .filter(({ url }) => takes(matches, url) && takes(granted, url))
    .map(({ id }) => id);
}

/**
 * Puts the manifest's content scripts into the open tabs they match, `occasion` as the
 * warnings say when, only the tabs of the `granted` sites when given.
 */
async function putContentScriptsIn(
  occasion: string,
  warn: Warn,
  { granted, connected = [] }: { granted?: readonly string[]; connected?: readonly number[] } = {},
): Promise<void> {
  const injected = await injectContentScripts({
    scripts: parseContentScripts(browser.runtime.getManifest().content_scripts),
    queryTabs: (matches) => tabsMatching(matches, granted),
    execute: async ({ tabId, files, world, allFrames }) => {
      await browser.scripting.executeScript({
        target: { tabId, allFrames },
        files: scriptPaths(files),
        world,
      });
    },
    warn,
    occasion,
    connected,
  });
  if (injected > 0) console.info(`[zen-recorder] content scripts put into open tabs: ${injected}`);
}

/**
 * Once the extension is installed or updated. A browser update restarts the browser, and the tabs
 * it restores load the scripts themselves.
 */
async function afterInstall(reason: string, warn: Warn): Promise<void> {
  if (reason !== 'install' && reason !== 'update') return;
  await putContentScriptsIn('at the install or update', warn);
}

/**
 * How long the extension's own start waits for the browser to say why it started (an install or
 * an update, `onInstalled`; the browser's own start, `onStartup`): both come as soon as the worker
 * has registered its listeners.
 */
const START_REASON_WAIT_MS = 2_000;

/**
 * Once the person turns the extension on again (Chrome's extensions page): Chrome says nothing of
 * it to the extension, no `onInstalled`, and puts no content script into the tabs already open,
 * while the scripts the extension had there stopped with it. A meeting tab's recorder kept
 * recording with no bridge to take what it recorded, and its card was gone, until a later start
 * saved the part the background had as recovered. So at the extension's own start
 * (`claimExtensionStart`) that is neither an install or an update nor the browser's start, whose
 * tabs load the scripts themselves, the background puts them into the open tabs whose bridge is not
 * connected; the recorder pairs with the new bridge and hands over what it held.
 */
async function afterTurnOn(
  saidWhy: () => boolean,
  connected: () => readonly number[],
  warn: Warn,
): Promise<void> {
  if (!(await claimExtensionStart(browser.storage.session))) return;
  await new Promise((resolve) => setTimeout(resolve, START_REASON_WAIT_MS));
  if (saidWhy()) return;
  await putContentScriptsIn('once the extension was turned on again', warn, {
    connected: connected(),
  });
}

/**
 * Once the person grants sites they withheld (Chrome's site access, Firefox's add-on permissions,
 * or the popup's Grant access): neither browser puts the content scripts into the tabs already open
 * on them, so the background does, and a recorder that came after the page says the tab needs a
 * reload, rather than the tab showing nothing at all.
 */
async function afterGrant(
  origins: readonly string[],
  connected: readonly number[],
  warn: Warn,
): Promise<void> {
  if (origins.length === 0) return;
  await putContentScriptsIn('once access to the site was granted', warn, {
    granted: origins,
    connected,
  });
}

/** The worker's window clients, the offscreen document among them. */
const matchClients = async (): Promise<readonly unknown[]> => {
  const clients: unknown = Reflect.get(globalThis, 'clients');
  if (typeof clients !== 'object' || clients === null) return [];
  const matchAll: unknown = Reflect.get(clients, 'matchAll');
  if (typeof matchAll !== 'function') return [];
  const found: unknown = await Reflect.apply(matchAll, clients, [
    { includeUncontrolled: true, type: 'window' },
  ]);
  return Array.isArray(found) ? found : [];
};

/**
 * `whileWorking` is the keep-alive's call as held work starts and every 20 s while it runs: an
 * extension API call, which keeps the worker alive and can make sure the work is come back for.
 */
export function createBackgroundPlatform(
  platform: Platform,
  whileWorking: () => Promise<unknown>,
): BackgroundPlatform {
  const objectUrls: ObjectUrls =
    platform.objectUrls === 'offscreen'
      ? createOffscreenObjectUrls({
          hasDocument: () => browser.offscreen.hasDocument(),
          createDocument: () =>
            browser.offscreen.createDocument({
              url: OFFSCREEN_PATH.slice(1),
              reasons: [browser.offscreen.Reason.BLOBS],
              justification: 'Object URLs for the recordings and notes the downloads API saves.',
            }),
          matchClients,
          createChannel: () => new MessageChannel(),
          setTimeout: (handler, ms) => setTimeout(handler, ms),
          clearTimeout: (id) => clearTimeout(id),
        })
      : {
          create: async (blob) => URL.createObjectURL(blob),
          revoke: (url) => URL.revokeObjectURL(url),
        };
  const keepAlive: KeepAlive = platform.backgroundStopsWhenIdle
    ? createKeepAlive({
        ping: whileWorking,
        setInterval: (handler, ms) => setInterval(handler, ms),
        clearInterval: (id) => clearInterval(id),
      })
    : { hold: (work) => work() };
  return {
    objectUrls,
    keepAlive,
    ...(platform.portMessages === 'json' ? { decode: decodePortMessage } : {}),
    copyChunks: platform.storedChunks === 'bytes',
    watchOpenTabs: (connected, warn) => {
      if (platform.contentScriptsAfterUpdate === 'background') {
        let saidWhy = false;
        browser.runtime.onInstalled.addListener(({ reason }) => {
          saidWhy = true;
          afterInstall(reason, warn).catch((error: unknown) => warn('after the install:', error));
        });
        browser.runtime.onStartup.addListener(() => {
          saidWhy = true;
        });
        afterTurnOn(() => saidWhy, connected, warn).catch((error: unknown) =>
          warn('after the extension was turned on:', error),
        );
      }
      browser.permissions.onAdded.addListener(({ origins }) => {
        afterGrant(origins ?? [], connected(), warn).catch((error: unknown) =>
          warn('after a grant:', error),
        );
      });
    },
  };
}
