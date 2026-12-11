/**
 * The buttons a meeting tab's status card offers, by their words, as the person sees them: a
 * button the card keeps hidden is left out. None when the tab has no card.
 */
import type { Page } from 'puppeteer';
import { z } from 'zod';

export const readCardButtons = async (page: Page): Promise<string[]> =>
  z
    .array(z.string())
    .parse(
      await page.evaluate(() =>
        [...(window.__fixture.cardRoot()?.querySelectorAll<HTMLElement>('.zr-btn') ?? [])]
          .filter((button) => !button.hidden)
          .map((button) => button.textContent ?? ''),
      ),
    );
