/**
 * E2e scenario 130, run against every provider's fixture page: with the browser's font size at
 * "Very large" (24 px), the popup still shows at least ten characters of every text it cuts.
 *
 * The popup is 400 px wide whatever the font size, and a meeting card's first line holds the
 * meeting's title, the service's name and the recording's state; a saved recording's line, its
 * length, size, service and state. The title and the state gave way to the others, all the way:
 * at 24 px the title read "F…" (36 of 114 px) and the state "r." (11 of 85 px), and the title is
 * what tells one meeting from another. The scenario starts a browser of its own at 24 px (Chrome's
 * `webkit.webprefs.default_font_size`, Firefox's `font.size.variable.x-western`), records a few
 * seconds and saves them, so the popup shows the meeting's card and the recording, and wants every
 * text the popup cuts with an ellipsis to show ten characters' width at least, or all of itself.
 */
import { z } from 'zod';
import {
  currentRecordingId,
  EXTENSION_DIR,
  launch,
  openMeeting,
  pressCardButtonWhenShown,
  probe,
  sleep,
  waitFor,
  waitForExtensionReady,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';
import { waitForFinalized } from './wait-for-finalized';

/** Chrome's "Very large" font size. */
const FONT_SIZE = 24;
/** How many characters a cut text shows at least. */
const SHOWN_CHARACTERS = 10;

const cutTextSchema = z.object({
  fontSize: z.string(),
  texts: z.array(
    z.object({ text: z.string(), shown: z.number(), whole: z.number(), tenCharacters: z.number() }),
  ),
});

export async function scenarioPopupLargeText({ target }: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 130: a ${FONT_SIZE} px font size → the popup shows ${SHOWN_CHARACTERS} characters of every text it cuts`,
  );
  const url = meetingUrl(target);
  const browser = await launch({ fontSize: FONT_SIZE });
  try {
    await browser.installExtension(EXTENSION_DIR);
    await waitForExtensionReady(browser, url);
    const page = await openMeeting(browser, url);
    await page.bringToFront();
    await page.click('#start');
    const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
    await waitForEveryTrack(page, id);
    await sleep(2_000);
    await pressCardButtonWhenShown(page, 'Stop');
    await waitForFinalized(page, [id]);
    const read = cutTextSchema.parse(await probe(page, 'popup:cut-text'));
    console.log(`  the popup's root font size: ${read.fontSize}`);
    for (const one of read.texts) {
      console.log(
        `  "${one.text}": ${one.shown} of ${one.whole} px shown, ${SHOWN_CHARACTERS} characters ${one.tenCharacters} px`,
      );
    }
    const short = read.texts.filter(
      (one) => one.shown + 1 < Math.min(one.whole, one.tenCharacters),
    );
    const problems = [
      ...(read.fontSize === `${FONT_SIZE}px` ? [] : [`the popup's font size is ${read.fontSize}`]),
      ...(read.texts.length > 0 ? [] : ['the popup cuts no text the scenario could read']),
      ...short.map(
        (one) =>
          `"${one.text}" shows ${one.shown} px of ${one.whole}, under ${SHOWN_CHARACTERS} characters (${one.tenCharacters} px)`,
      ),
    ];
    if (problems.length > 0) throw new Error(problems.join('; '));
  } finally {
    await browser.close();
  }
}

export const registration = {
  name: '130',
  // After 129: it starts a browser of its own, which leaves the run's browser as it was.
  after: '129',
  scenario: scenarioPopupLargeText,
} satisfies ScenarioRegistration;
