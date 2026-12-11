/**
 * The background's side of the platform (`getPlatform`): where object URLs for downloads come
 * from, whether long work keeps the background alive, how a tab's Port messages are read, and who
 * puts the content scripts into the tabs open at an install or an update. Firefox does all four
 * itself; Chrome's service worker gets an offscreen document, a keep-alive, the decoder of the
 * bytes its JSON-only Port carries, and puts the content scripts in after an update.
 */
import { browser, MatchPattern, type ScriptPublicPath } from '#imports';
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
  /** What the background does on `runtime.onInstalled`, for the reason it gives. */
  afterInstall: (reason: string, warn: (message: string) => void) => Promise<void>;
}

/**
 * A script of the extension, as WXT names one: its path from the extension's root with a leading
 * slash (the manifest writes it without).
 */
const isScriptPath = (path: string): path is ScriptPublicPath => /^\/[\w./-]+\.js$/.test(path);

const scriptPaths = (files: readonly string[]): ScriptPublicPath[] =>
  files.map((file) => `/${file}`).filter(isScriptPath);

/**
 * The open tabs one of `matches` takes, by their own address: `tabs.query` ignores `url` for an
 * address the extension may not read (site access withheld in Chrome's settings), and then lists
 * every tab, another service's among them.
 */
async function tabsMatching(matches: string[]): Promise<number[]> {
  const patterns = matches.map((pattern) => new MatchPattern(pattern));
  return (await browser.tabs.query({ url: matches })).flatMap((tab) => {
    const { id, url } = tab;
    return id !== undefined && url !== undefined && patterns.some((p) => p.includes(url))
      ? [id]
      : [];
  });
}

/**
 * Puts the manifest's content scripts into the open tabs they match (Chrome), once the extension
 * is installed or updated. A browser update restarts the browser, and the tabs it restores load
 * the scripts themselves.
 */
async function putContentScriptsIn(reason: string, warn: (message: string) => void): Promise<void> {
  if (reason !== 'install' && reason !== 'update') return;
  const injected = await injectContentScripts({
    scripts: parseContentScripts(browser.runtime.getManifest().content_scripts),
    queryTabs: tabsMatching,
    execute: async ({ tabId, files, world, allFrames }) => {
      await browser.scripting.executeScript({
        target: { tabId, allFrames },
        files: scriptPaths(files),
        world,
      });
    },
    warn,
  });
  if (injected > 0) console.info(`[zen-recorder] content scripts put into open tabs: ${injected}`);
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

export function createBackgroundPlatform(platform: Platform): BackgroundPlatform {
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
        ping: () => browser.runtime.getPlatformInfo(),
        setInterval: (handler, ms) => setInterval(handler, ms),
        clearInterval: (id) => clearInterval(id),
      })
    : { hold: (work) => work() };
  return {
    objectUrls,
    keepAlive,
    ...(platform.portMessages === 'json' ? { decode: decodePortMessage } : {}),
    afterInstall:
      platform.contentScriptsAfterUpdate === 'background' ? putContentScriptsIn : async () => {},
  };
}
