/**
 * E2e scenario 59, run against every provider's fixture page: a tile the page paints over another
 * one (a floating self view) is on top in the recording too.
 *
 * The compositor draws every tile where the page shows it, so where two tiles overlap, the order
 * it draws them in decides which one the recording shows. It drew them sorted by tile id, and a
 * self view floating over the remote participant was drawn under that tile whenever its id sorted
 * first: always on the Meet and Zoom fixtures, at random on Teams, whose tile ids are random. The
 * fixture floats the user's own tile, its camera one solid colour, over the remote tile's corner and
 * later in the document, where the page paints it on top. In the last second of the saved file, the
 * middle of that self view must show its colour.
 */
import { sleep } from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { recordFloatedSelfView } from './self-view-colour';

export async function scenarioSelfViewOnTop(context: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${context.target.id} scenario 59: a self view floats over the remote tile → it is on top in the recording too`,
  );
  await recordFloatedSelfView(
    context,
    () => sleep(3_000),
    'the self view floating over the remote tile is not on top in the recording',
  );
}

export const registration = {
  name: '59',
  after: '50',
  scenario: scenarioSelfViewOnTop,
} satisfies ScenarioRegistration;
