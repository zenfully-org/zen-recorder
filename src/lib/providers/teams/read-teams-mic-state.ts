/**
 * What Teams' own UI says about the user's microphone, or null when the page shows no microphone
 * control it can read.
 *
 * Teams sends a different track than the one `getUserMedia` returned and mutes that one, so the
 * track the recorder mirrors never changes: the UI is the only place the mute state can be read.
 * Locale-proof attributes only. The call toolbar's button comes first (the pre-join switch can stay
 * in the page behind it), in the layouts Teams has drawn it, newest first, then the pre-join and
 * lobby switch (`data-cid="toggle-mute-true"` = on):
 *   - 2026-12: `#microphone-button` (and `data-inp`) says it in `data-state`, in the values of
 *     `BUTTON_STATES`, taken from the function in Teams' own code that picks it. Only `mic-off` was
 *     seen in a saved page; an open microphone is `mic`, never `mic-on`.
 *   - 2026-09: `#mic-button` holds an icon, `ubar-mic-on-icon`, `-off-` or `-prohibited-`.
 *
 * A value it has not seen is `unknown`, never a guess: read as muted, it recorded a whole call
 * without the user's voice. The value comes with it, briefly and in safe characters, for
 * Diagnostics.
 */

export type TeamsMicState =
  | { kind: 'on' }
  | { kind: 'muted' }
  /** Teams is switching the microphone and says neither way for a moment. */
  | { kind: 'pending' }
  | { kind: 'unknown'; state: string };

type Kind = Exclude<TeamsMicState['kind'], 'unknown'>;

/** Every value Teams' code writes into the 2026-12 button's `data-state`. */
const BUTTON_STATES = new Map<string, Kind>([
  ['mic', 'on'],
  // On, with the speaking level drawn on the button.
  ['mic-volume-renderer', 'on'],
  // The microphone is on; only the speaker is muted.
  ['mic-speaker-muted', 'on'],
  ['mic-off', 'muted'],
  // The organizer does not let the user speak.
  ['mic-disabled', 'muted'],
  // The call's audio is off altogether.
  ['speaker-mute', 'muted'],
  // Teams cannot use the microphone, so it sends nothing.
  ['mic-error', 'muted'],
  ['mic-mute-pending', 'pending'],
  ['mic-unmute-pending', 'pending'],
]);

const ICONS = new Map<string, Kind>([
  ['ubar-mic-on-icon', 'on'],
  ['ubar-mic-off-icon', 'muted'],
  ['ubar-mic-prohibited-icon', 'muted'],
]);

/** The longest unknown value Diagnostics name. */
const MAX_STATE_LENGTH = 40;

function known(states: Map<string, Kind>, state: string): TeamsMicState {
  const kind = states.get(state);
  if (kind !== undefined) return { kind };
  return { kind: 'unknown', state: state.replace(/[^\w-]+/g, '_').slice(0, MAX_STATE_LENGTH) };
}

export function readTeamsMicState(root: ParentNode): TeamsMicState | null {
  const button = root.querySelector('#microphone-button, [data-inp="microphone-button"]');
  const state = button?.getAttribute('data-state');
  if (state != null) return known(BUTTON_STATES, state);
  const icon = root
    .querySelector('#mic-button svg[data-testid^="ubar-mic-"]')
    ?.getAttribute('data-testid');
  if (icon != null) return known(ICONS, icon);
  const toggle = root.querySelector('input[data-tid="toggle-mute"]')?.getAttribute('data-cid');
  if (toggle === 'toggle-mute-true') return { kind: 'on' };
  if (toggle === 'toggle-mute-false') return { kind: 'muted' };
  return null;
}
