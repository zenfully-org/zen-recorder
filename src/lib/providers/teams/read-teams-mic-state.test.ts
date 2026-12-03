import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeTeamsPage } from '@/test/fakes/create-fake-teams-page';
import { readTeamsMicState } from './read-teams-mic-state';

describe('readTeamsMicState', () => {
  const page = createFakeTeamsPage(document);
  beforeEach(() => document.body.replaceChildren());

  /** A 2026-12 call whose microphone button says `state`. */
  const showButtonState = (state: string): void => {
    page
      .showCall({ mic: 'on', layout: '2026-12' })
      .querySelector('#microphone-button')
      ?.setAttribute('data-state', state);
  };

  it('reads nothing without any microphone control', () => {
    expect(readTeamsMicState(document)).toBeNull();
    page.showCall({ mic: null });
    expect(readTeamsMicState(document)).toBeNull();
  });

  it.each([
    ['on', 'on'],
    ['off', 'muted'],
    ['prohibited', 'muted'],
  ] as const)('reads the call toolbar icon: %s', (mic, kind) => {
    page.showCall({ mic });
    expect(readTeamsMicState(document)).toEqual({ kind });
  });

  it('says it does not know an icon it has not seen', () => {
    page
      .showCall({ mic: 'on' })
      .querySelector('#mic-button svg')
      ?.setAttribute('data-testid', 'ubar-mic-something-new-icon');
    expect(readTeamsMicState(document)).toEqual({
      kind: 'unknown',
      state: 'ubar-mic-something-new-icon',
    });
  });

  it.each([
    ['on', 'on'],
    ['off', 'muted'],
    ['prohibited', 'muted'],
  ] as const)('reads the 2026-12 microphone button: %s', (mic, kind) => {
    page.showCall({ mic, layout: '2026-12' });
    expect(readTeamsMicState(document)).toEqual({ kind });
  });

  // Every value Teams' own code writes into the button's data-state (2026-12); it never writes
  // `mic-on`, and an open microphone read as muted recorded a whole call without the user's voice.
  it.each([
    ['mic', 'on'],
    ['mic-volume-renderer', 'on'],
    ['mic-speaker-muted', 'on'],
    ['mic-off', 'muted'],
    ['mic-disabled', 'muted'],
    ['speaker-mute', 'muted'],
    ['mic-error', 'muted'],
    ['mic-mute-pending', 'pending'],
    ['mic-unmute-pending', 'pending'],
  ] as const)('reads the 2026-12 data-state %s as %s', (state, kind) => {
    showButtonState(state);
    expect(readTeamsMicState(document)).toEqual({ kind });
  });

  it.each(['mic-on', 'call-video', 'microphone-live'])(
    'says it does not know the 2026-12 data-state %s',
    (state) => {
      showButtonState(state);
      expect(readTeamsMicState(document)).toEqual({ kind: 'unknown', state });
    },
  );

  it('names an unknown state in letters, digits and dashes only, and briefly', () => {
    showButtonState(`mic "on" <b>${'x'.repeat(80)}`);
    expect(readTeamsMicState(document)).toEqual({
      kind: 'unknown',
      state: `mic_on_b_${'x'.repeat(31)}`,
    });
  });

  it('reads past a 2026-12 microphone button without a data-state', () => {
    page
      .showCall({ mic: 'on', layout: '2026-12' })
      .querySelector('#microphone-button')
      ?.removeAttribute('data-state');
    expect(readTeamsMicState(document)).toBeNull();
  });

  it('knows the 2026-12 microphone button by its data-inp too', () => {
    page
      .showCall({ mic: 'off', layout: '2026-12' })
      .querySelector('#microphone-button')
      ?.removeAttribute('id');
    expect(readTeamsMicState(document)).toEqual({ kind: 'muted' });
  });

  it('ignores icons of other buttons', () => {
    const call = page.showCall({ mic: null });
    const other = document.createElement('button');
    other.id = 'video-button';
    const icon = document.createElement('svg');
    icon.setAttribute('data-testid', 'ubar-mic-off-icon');
    other.append(icon);
    call.append(other);
    expect(readTeamsMicState(document)).toBeNull();
  });

  it.each([
    [true, 'on'],
    [false, 'muted'],
  ] as const)('reads the pre-join switch: microphone on = %s', (micOn, kind) => {
    page.showPrejoin({ micOn });
    expect(readTeamsMicState(document)).toEqual({ kind });
    document.body.replaceChildren();
    page.showLobby({ micOn });
    expect(readTeamsMicState(document)).toEqual({ kind });
  });

  it('reads nothing from a switch in an unknown state', () => {
    page.showPrejoin().querySelector('[data-tid="toggle-mute"]')?.setAttribute('data-cid', 'x');
    expect(readTeamsMicState(document)).toBeNull();
  });

  it('prefers the call toolbar over a pre-join switch left in the page', () => {
    page.showPrejoin({ micOn: true });
    page.showCall({ mic: 'off' });
    expect(readTeamsMicState(document)).toEqual({ kind: 'muted' });
  });
});
