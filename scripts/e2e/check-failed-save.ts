/**
 * Stops a recording while something keeps the browser from saving it, and checks what the person
 * is told and what they can do: the scenarios about a save the browser refuses to write (a file
 * where the download folder goes, a policy that forbids downloads) share it.
 */
import path from 'node:path';
import type { Page } from 'puppeteer';
import { z } from 'zod';
import {
  backgroundDiagnostics,
  newRecordings,
  pressCardButton,
  probe,
  storedRecording,
  toastsOf,
  waitFor,
} from './harness';

const rowSchema = z.object({ text: z.string(), buttons: z.array(z.string()) });

async function readRow(page: Page, name: 'popup:recording-row' | 'popup:retry-save') {
  const answer = await probe(page, name);
  const row = rowSchema.safeParse(answer);
  if (!row.success) throw new Error(`${name} probe: ${JSON.stringify(answer)}`);
  return row.data;
}

const statusOf = async (page: Page, id: string) => (await storedRecording(page, id))?.status;

/** What the failure left in the store, the popup, the tab and Diagnostics; one line per problem. */
async function checkFailureWords(page: Page, id: string, cause: string): Promise<string[]> {
  const error = (await storedRecording(page, id))?.error ?? '';
  console.log(`  ${id}: failed (${error})`);
  const row = await readRow(page, 'popup:recording-row');
  console.log(`  the popup's row: "${row.text}", buttons: ${row.buttons.join(', ') || 'none'}`);
  const toast = await waitFor(
    'an error toast',
    async () => (await toastsOf(page)).find((shown) => shown.kind === 'error') ?? null,
    10_000,
  ).catch(() => null);
  console.log(`  the tab's toast: ${toast?.text ?? 'none'}`);
  const lines = (await backgroundDiagnostics(page)).filter((line) => line.includes(id));
  const failedLine = lines.find((line) => line.includes('failed'));
  console.log(`  Diagnostics: ${failedLine ?? 'no line says the save failed'}`);
  const says = (where: string, text: string | undefined) =>
    text?.includes(cause) && text.includes('Retry save')
      ? []
      : [`${where} does not name the ${cause} and Retry save: ${text ?? 'nothing'}`];
  return [
    ...says('the stored failure', error),
    ...says("the popup's row", row.text),
    ...(row.buttons.includes('Retry save') ? [] : [`the row offers ${row.buttons.join(', ')}`]),
    ...says("the tab's toast", toast?.text),
    ...says('Diagnostics', failedLine),
  ];
}

/**
 * Presses the card's Stop on the recording `id`, whose save must then fail. Every word about the
 * failure must name `cause` and Retry save, and the popup must offer Retry save. Then `mend` takes
 * the cause away (whatever happened before), and Retry save must save the recording as the one new
 * file since `before`. Returns one line per problem.
 */
export async function checkFailedSave(
  page: Page,
  id: string,
  { cause, mend, before }: { cause: string; mend: () => unknown; before: Set<string> },
): Promise<string[]> {
  let problems: string[];
  try {
    // The toast is read from the page, and a click waits for its button in view: put it in front.
    await page.bringToFront();
    await pressCardButton(page, 'Stop');
    const status = await waitFor(
      'the recording saved or failed',
      async () => {
        const now = await statusOf(page, id);
        return now === 'failed' || now === 'saved' ? now : null;
      },
      30_000,
    );
    if (status === 'saved')
      throw new Error('the browser saved the recording: nothing kept it from saving');
    problems = await checkFailureWords(page, id, cause);
  } finally {
    await mend();
  }
  await readRow(page, 'popup:retry-save');
  await waitFor(
    'the recording saved on Retry save',
    async () => ((await statusOf(page, id)) === 'saved' ? true : null),
    30_000,
  );
  const files = await newRecordings(before);
  console.log(`  saved on Retry save: ${files.map((file) => path.basename(file)).join(', ')}`);
  return files.length === 1 ? problems : [...problems, `${files.length} new files, not one`];
}
