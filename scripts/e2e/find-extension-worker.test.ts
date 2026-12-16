import { describe, expect, it } from 'vitest';
import { chromeExtensionId } from '../build/get-browser-manifest';
import { findExtensionWorker } from './find-extension-worker';

interface FakeTarget {
  type(): string;
  url(): string;
}

const target = (type: string, url: string): FakeTarget => ({ type: () => type, url: () => url });

/** Answers `waitForTarget` with the first of `targets` the predicate takes, as Puppeteer does. */
function browserWith(targets: FakeTarget[]) {
  const waits: (number | undefined)[] = [];
  return {
    waits,
    async waitForTarget(
      predicate: (candidate: FakeTarget) => boolean,
      options?: { timeout?: number },
    ): Promise<FakeTarget> {
      waits.push(options?.timeout);
      const found = targets.find(predicate);
      if (found === undefined) throw new Error('no target the predicate takes');
      return found;
    },
  };
}

describe('findExtensionWorker', () => {
  const ours = target('service_worker', `chrome-extension://${chromeExtensionId()}/background.js`);

  it("takes the extension's own service worker over one of Chrome's own extensions", async () => {
    const browser = browserWith([
      target('service_worker', 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/worker.js'),
      target('page', `chrome-extension://${chromeExtensionId()}/popup.html`),
      ours,
    ]);

    expect(await findExtensionWorker(browser)).toBe(ours);
  });

  it('waits 10 s for it unless told otherwise', async () => {
    const browser = browserWith([ours]);

    await findExtensionWorker(browser);
    await findExtensionWorker(browser, 30_000);

    expect(browser.waits).toEqual([10_000, 30_000]);
  });
});
