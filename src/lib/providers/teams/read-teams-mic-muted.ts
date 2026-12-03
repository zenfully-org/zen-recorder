const MIC_ON_ICON = 'ubar-mic-on-icon';
const MIC_ON_STATE = 'mic-on';

/**
 * The microphone state Teams' own UI shows, or null when the page has no microphone control.
 * Teams sends a different track than the one `getUserMedia` returned and mutes that one, so the
 * track the recorder mirrors never changes: the UI is the only place the mute state can be read.
 * Locale-proof attributes only. The call toolbar's button comes first (the pre-join switch can stay in the page behind it), in the layouts Teams has drawn
 * it, newest first, then the pre-join and lobby switch (`data-cid="toggle-mute-true"` = on):
 *   - 2026-12: `#microphone-button` (and `data-inp`) says it in `data-state`, `mic-on` or
 *     `mic-off`.
 *   - 2026-09: `#mic-button` holds an icon, `ubar-mic-on-icon`, `-off-` or `-prohibited-`.
 * Every microphone state but "on" counts as muted, as Teams draws the not-allowed one too.
 */
export function readTeamsMicMuted(root: ParentNode): boolean | null {
  const button = root.querySelector('#microphone-button, [data-inp="microphone-button"]');
  const state = button?.getAttribute('data-state') ?? '';
  if (state.startsWith('mic-')) return state !== MIC_ON_STATE;
  const icon = root.querySelector('#mic-button svg[data-testid^="ubar-mic-"]');
  if (icon) return icon.getAttribute('data-testid') !== MIC_ON_ICON;
  const toggle = root.querySelector('input[data-tid="toggle-mute"]')?.getAttribute('data-cid');
  if (toggle === 'toggle-mute-true') return false;
  if (toggle === 'toggle-mute-false') return true;
  return null;
}
