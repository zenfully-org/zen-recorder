/**
 * E2e scenario 112, run against every provider's fixture page: the user's own tile keeps its video
 * after they stop presenting their screen.
 *
 * Google Meet reuses its `<video>` elements: once the user stops presenting, their tile can hold a
 * hidden one (no box, no stream) before the one that plays the camera, depending on which element
 * Meet moved where. The Meet provider took a tile's first `<video>`, so then, for the rest of the
 * meeting, the recording drew the user's tile as their initials, once a second. The fake Meet page
 * always leaves the hidden `<video>` first. The
 * user's tile floats over the remote one, painted one colour (as in scenario 59); the user shares a
 * screen and stops; in the file's last second the middle of their tile must still show the colour.
 */
import { sleep, waitFor } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { recordFloatedSelfView } from './self-view-colour';

export async function scenarioOwnShareEnds(context: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${context.target.id} scenario 112: the user stops presenting → their tile keeps its video in the recording`,
  );
  await recordFloatedSelfView(
    context,
    async (page) => {
      // A real click: the page may ask for a screen only inside one.
      await page.click('#share-screen');
      await waitFor(
        'the share',
        () => page.evaluate(() => window.__fixture.sharingScreen()),
        10_000,
      );
      await sleep(2_000);
      await page.evaluate(() => window.__fixture.stopScreenShare());
      await sleep(3_000);
    },
    "the user's tile lost its video once they stopped presenting",
  );
}

export const registration = {
  name: '112',
  // Beside scenario 59, which floats the self view the same way.
  after: '59',
  scenario: scenarioOwnShareEnds,
} satisfies ScenarioRegistration;
