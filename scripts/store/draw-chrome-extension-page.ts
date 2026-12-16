/**
 * Pictures of the extension's own pages (the popup, the Options page) in Chrome. Chrome lets
 * DevTools open a `chrome-extension:` page in a tab of its own and take its screenshot, so the
 * page is opened in a new tab of the picture's size and drawn at the picture's scale. Firefox
 * refuses both for a `moz-extension:` page: `drawExtensionPage` draws it there.
 */
import type { Browser } from 'puppeteer';
import { z } from 'zod';
import { waitFor } from '../e2e/harness';
import type { ExtensionPicture } from './draw-extension-page';

const READY_MS = 20_000;
/** The tab the page is drawn in: the meeting tab's size. */
const VIEWPORT = { width: 1280, height: 800 };

const frameSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

/** Draws `picture` from the extension `extensionId` in Chrome and returns it as PNG bytes. */
export async function drawChromeExtensionPage(
  browser: Browser,
  extensionId: string,
  picture: ExtensionPicture,
): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    await page.setViewport({ ...VIEWPORT, deviceScaleFactor: picture.scale });
    await page.goto(`chrome-extension://${extensionId}/${picture.path}`);
    await waitFor(
      `${picture.path} ready`,
      async () => (await page.evaluate(picture.ready)) === true,
      READY_MS,
    );
    const frame = frameSchema.parse(
      JSON.parse(z.string().parse(await page.evaluate(picture.frame))),
    );
    return Buffer.from(await page.screenshot({ clip: frame, captureBeyondViewport: true }));
  } finally {
    await page.close();
  }
}
