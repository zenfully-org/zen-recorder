/**
 * E2e scenario 115, run against every provider's fixture page: the popup draws its marks with
 * icons of its own, never with a font's emoji.
 *
 * The popup marked a recording with video, and the number of video tiles being recorded, with the
 * 🎥 emoji. Firefox ships an emoji font of its own and drew it; Chrome uses the system's, and on a
 * Linux system without one it drew an empty box. The scenario records a call with video and reads
 * the popup through the background (`popup:cards`, `popup:recording-row`): the meeting tab's card
 * and the recording's row must each show their video mark as an icon (an `svg`), and nothing the
 * popup says may hold an emoji. The fixture's meeting title holds none, so any would be the
 * popup's own.
 */
import { z } from 'zod';
import {
  currentRecordingId,
  openMeeting,
  pressCardButton,
  probe,
  storedRecording,
  waitFor,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

const markSchema = z.object({ title: z.string(), text: z.string(), icon: z.boolean() });
const cardsSchema = z.object({ cards: z.array(z.string()), marks: z.array(markSchema) });
const rowSchema = z.object({ text: z.string(), marks: z.array(markSchema) });

/** The two marks of a recording with video: on the meeting tab's card, and on its row. */
const TILES_MARK = 'video tiles being recorded';
const VIDEO_MARK = 'includes video';
const EMOJI = /\p{Extended_Pictographic}/u;

function checkMark(marks: z.infer<typeof markSchema>[], title: string, where: string): string[] {
  const mark = marks.find((candidate) => candidate.title === title);
  if (!mark) return [`${where} shows no mark "${title}"`];
  console.log(
    `  ${where}: "${title}" ${mark.icon ? 'is an icon' : 'is no icon'}, text "${mark.text}"`,
  );
  return mark.icon ? [] : [`${where} draws "${title}" as "${mark.text}", not as an icon`];
}

export async function scenarioPopupMarksAreIcons({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(`▶ ${target.id} scenario 115: the popup draws its marks as icons, never as emoji`);
  const page = await openMeeting(browser, meetingUrl(target));
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  const { cards, marks } = cardsSchema.parse(await probe(page, 'popup:cards'));
  const row = rowSchema.parse(await probe(page, 'popup:recording-row'));
  const said = [...cards, row.text].filter((text) => EMOJI.test(text));
  const problems = [
    ...checkMark(marks, TILES_MARK, "the meeting tab's card"),
    ...checkMark(row.marks, VIDEO_MARK, "the recording's row"),
    ...said.map((text) => `the popup says "${text}", with an emoji`),
  ];
  await pressCardButton(page, 'Stop');
  await waitFor(
    `${id} saved`,
    async () => ((await storedRecording(page, id))?.status === 'saved' ? true : null),
    90_000,
  );
  await page.close();
  if (problems.length > 0) throw new Error(problems.join('; '));
}

// Beside scenario 114, the other one that reads what an extension page shows.
export const registration = {
  name: '115',
  after: '114',
  scenario: scenarioPopupMarksAreIcons,
} satisfies ScenarioRegistration;
