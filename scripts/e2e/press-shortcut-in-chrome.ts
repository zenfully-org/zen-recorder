/**
 * Chrome's way to press an extension shortcut for the end-to-end run (`pressShortcut` on Firefox
 * types it in the browser window's chrome scope). The DevTools protocol's key events reach the
 * browser's accelerators before the page, as a key a person presses does, so they go to the tab
 * in front.
 */
import type { Browser, KeyInput, Page } from 'puppeteer';
import { shortcutKeys } from './press-shortcut';

/** The tab in front: the last one whose document is visible. */
async function frontPage(browser: Browser): Promise<Page> {
  const pages = await browser.pages();
  const visible = await Promise.all(
    pages.map((page) =>
      page.evaluate(() => document.visibilityState === 'visible').catch(() => false),
    ),
  );
  const front = pages.filter((_page, index) => visible[index]).at(-1);
  if (!front) throw new Error('no tab is in front to press the shortcut in');
  return front;
}

const isKeyInput = (key: string): key is KeyInput => key.length > 0;

/** Presses `shortcut` in the tab in front, its keys down in order and up in reverse. */
export async function pressShortcutInChrome(browser: Browser, shortcut: string): Promise<void> {
  const page = await frontPage(browser);
  const keys = shortcutKeys(shortcut)
    .map((key) => key.code)
    .filter(isKeyInput);
  for (const key of keys) await page.keyboard.down(key);
  for (const key of keys.reverse()) await page.keyboard.up(key);
}
