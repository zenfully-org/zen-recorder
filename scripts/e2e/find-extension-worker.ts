import { chromeExtensionId } from '../build/get-browser-manifest';

/** What the lookup reads of a browser target. */
interface WorkerTarget {
  type(): string;
  url(): string;
}

/**
 * The service worker of the extension under test, in Chrome. Not the first extension worker: a
 * Chrome runs extensions of its own (its component extensions, which Puppeteer's
 * `--disable-component-extensions-with-background-pages` keeps from starting), and one of theirs
 * can come first. Taken for ours, it answered `chrome://extensions` that its site access cannot
 * be changed, and it has no `chrome.tabs` of ours to mute or a background of ours to stop.
 */
export async function findExtensionWorker<T extends WorkerTarget>(
  browser: {
    waitForTarget(predicate: (target: T) => boolean, options?: { timeout?: number }): Promise<T>;
  },
  timeoutMs = 10_000,
): Promise<T> {
  const origin = `chrome-extension://${chromeExtensionId()}/`;
  return browser.waitForTarget(
    (target) => target.type() === 'service_worker' && target.url().startsWith(origin),
    { timeout: timeoutMs },
  );
}
