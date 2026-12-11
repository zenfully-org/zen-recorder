import { beforeEach, describe, expect, it } from 'vitest';
import { readMeetMicMuted } from './read-meet-mic-muted';

/** One of Meet's toggle buttons, its icon nested as Meet nests it (`i > span > i`). */
function toggle(icon: string, isMuted: string | null): HTMLElement {
  const button = document.createElement('button');
  if (isMuted !== null) button.setAttribute('data-is-muted', isMuted);
  const outer = document.createElement('i');
  outer.className = 'google-symbols';
  const holder = document.createElement('span');
  const inner = document.createElement('i');
  inner.className = 'google-symbols';
  inner.textContent = icon;
  holder.append(inner);
  outer.append(holder);
  button.append(outer);
  return button;
}

describe('readMeetMicMuted', () => {
  beforeEach(() => document.body.replaceChildren());

  it.each([
    { name: 'the microphone on', buttons: [toggle('mic', 'false')], muted: false },
    { name: 'the microphone muted', buttons: [toggle('mic_off', 'true')], muted: true },
    {
      name: 'the camera off and the microphone on: only the microphone button counts',
      buttons: [toggle('videocam_off', 'true'), toggle('mic', 'false')],
      muted: false,
    },
    { name: 'the camera button alone', buttons: [toggle('videocam', 'true')], muted: null },
    { name: 'no button at all', buttons: [], muted: null },
    {
      name: 'a microphone button without the attribute',
      buttons: [toggle('mic', null)],
      muted: null,
    },
    {
      name: 'a value Meet was never seen to write',
      buttons: [toggle('mic', 'partly')],
      muted: null,
    },
  ])('reads $name as $muted', ({ buttons, muted }) => {
    document.body.append(...buttons);
    expect(readMeetMicMuted(document)).toBe(muted);
  });
});
