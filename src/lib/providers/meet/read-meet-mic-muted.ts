/**
 * Whether the user's microphone is muted, as Meet's microphone button shows it: its
 * `data-is-muted` attribute. The camera's button carries the attribute too, so the microphone's is
 * the one whose icon is `mic` or `mic_off` (Material Symbols ligatures, the same in every UI
 * language). Meet in Chrome sends a processed copy of the microphone (a `MediaStreamTrackGenerator`
 * fed by a `MediaStreamTrackProcessor`) and mutes that copy, never the `getUserMedia` track the
 * recorder follows, so the track alone kept recording a muted user.
 *
 * The values seen (Chrome 157, 2026-12-11): "false" while the microphone is on, "true" while it is
 * muted. Any other value, or no such button, is null: cannot tell.
 */

const SYMBOL_SELECTOR = '.google-symbols, .material-icons, .material-symbols-outlined';
const MIC_ICONS = new Set<string | undefined>(['mic', 'mic_off']);
const MUTED = new Map([
  ['true', true],
  ['false', false],
]);

const isMicrophoneButton = (button: Element): boolean =>
  [...button.querySelectorAll(SYMBOL_SELECTOR)].some((icon) =>
    MIC_ICONS.has(icon.textContent?.trim()),
  );

export function readMeetMicMuted(root: ParentNode): boolean | null {
  const button = [...root.querySelectorAll('[data-is-muted]')].find(isMicrophoneButton);
  return MUTED.get(button?.getAttribute('data-is-muted') ?? '') ?? null;
}
