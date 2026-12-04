/**
 * What the page's recorder says of the call, for the scenarios that join one (105, 106): its
 * state, whether it reads the user admitted, how many others it counts and the recording it
 * writes. A page without a recorder parses as a failure.
 */
import type { Page } from 'puppeteer';
import { z } from 'zod';

const callSnapshotSchema = z.object({
  state: z.string(),
  admitted: z.boolean(),
  others: z.number().optional(),
  recordingId: z.string().nullable().optional(),
});

export async function readCallSnapshot(page: Page) {
  return callSnapshotSchema.safeParse(
    await page.evaluate(() => window.__zenRecorderPage?.snapshot() ?? null),
  );
}
