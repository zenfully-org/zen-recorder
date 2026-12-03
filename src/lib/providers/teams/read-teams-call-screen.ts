/** Where the user is in Teams' call flow, as told by the screen the page is showing. */
export type TeamsCallScreen = 'none' | 'prejoin' | 'connecting' | 'lobby' | 'call';

/** The toolbar's hang-up button, by its id or by `data-inp`, which Teams gives it the same name. */
const HANGUP = ['#hangup-button', '[data-inp="hangup-button"]'];

/**
 * Where the call's hang-up button has been seen, newest first. Teams moves its call UI: each
 * layout is dated, and an old one stays as long as a page may still draw it.
 */
const CALL_TOOLBARS = [
  // 2026-12, teams.cloud.microsoft: the toolbar sits in the app's header, beside the call screen.
  '[data-tid="ubar-toolbar-wrapper"]',
  // 2026-09: the toolbar inside the call screen.
  '[data-cid="call-screen-wrapper"]',
];

const CALL_CONTROLS = CALL_TOOLBARS.flatMap((toolbar) =>
  HANGUP.map((button) => `${toolbar} ${button}`),
).join(', ');

/**
 * Each step before the call has a screen of its own (`data-tid`); the call itself is the toolbar's
 * hang-up button. A waiting screen wins: Teams connects media in the lobby, and the lobby keeps
 * the pre-join controls in the page.
 */
export function readTeamsCallScreen(root: ParentNode): TeamsCallScreen {
  if (root.querySelector('[data-tid="calling-lobby-screen"]')) return 'lobby';
  if (root.querySelector('[data-tid="calling-connecting-screen"]')) return 'connecting';
  if (root.querySelector('[data-tid="calling-prejoin-screen"]')) return 'prejoin';
  if (root.querySelector(CALL_CONTROLS)) return 'call';
  return 'none';
}
