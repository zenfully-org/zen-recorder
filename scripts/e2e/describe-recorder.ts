/** What the status card and the page's recorder say, for a wait or a check that failed. */
import type { Page } from 'puppeteer';
import { overlayState } from './harness';
import { readCallSnapshot } from './read-call-snapshot';

export async function describeRecorder(page: Page): Promise<string> {
  const snapshot = await readCallSnapshot(page);
  const seen = snapshot.success ? JSON.stringify(snapshot.data) : 'no snapshot';
  return `the status card says ${(await overlayState(page)) ?? 'nothing'}; the recorder reads ${seen}`;
}
