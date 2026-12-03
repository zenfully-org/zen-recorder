import { beforeEach, describe, expect, it } from 'vitest';
import { createFakeTeamsPage } from '@/test/fakes/create-fake-teams-page';
import { readTeamsCallScreen } from './read-teams-call-screen';

describe('readTeamsCallScreen', () => {
  const page = createFakeTeamsPage(document);
  beforeEach(() => document.body.replaceChildren());

  it('sees no call on a page without call UI', () => {
    document.body.append(document.createElement('main'));
    expect(readTeamsCallScreen(document)).toBe('none');
  });

  it.each([
    ['prejoin', () => page.showPrejoin()],
    ['connecting', () => page.showConnecting()],
    ['lobby', () => page.showLobby()],
    ['call', () => page.showCall()],
  ] as const)('recognizes the %s screen', (expected, build) => {
    build();
    expect(readTeamsCallScreen(document)).toBe(expected);
  });

  // Teams moved the call toolbar out of the call screen into the app's header (2026-12).
  it.each(['2026-09', '2026-12'] as const)('recognizes the call in its %s layout', (layout) => {
    page.showCall({ layout });
    expect(readTeamsCallScreen(document)).toBe('call');
  });

  it.each(['2026-09', '2026-12'] as const)(
    'does not take a %s call screen without the hang-up button for the call',
    (layout) => {
      page.showCall({ layout }).querySelector('#hangup-button')?.remove();
      expect(readTeamsCallScreen(document)).toBe('none');
    },
  );

  it('knows the hang-up button by its data-inp too, in case Teams drops its id', () => {
    page.showCall({ layout: '2026-12' }).querySelector('#hangup-button')?.removeAttribute('id');
    expect(readTeamsCallScreen(document)).toBe('call');
  });

  it('takes no hang-up button outside a call toolbar or call screen for a call', () => {
    const button = document.createElement('button');
    button.id = 'hangup-button';
    document.body.append(button);
    expect(readTeamsCallScreen(document)).toBe('none');
  });

  it('lets a waiting screen win over call controls that are already rendered', () => {
    page.showCall();
    page.showLobby();
    expect(readTeamsCallScreen(document)).toBe('lobby');
    document.body.replaceChildren();
    page.showCall();
    page.showConnecting();
    expect(readTeamsCallScreen(document)).toBe('connecting');
    document.body.replaceChildren();
    page.showCall();
    page.showPrejoin();
    expect(readTeamsCallScreen(document)).toBe('prejoin');
    document.body.replaceChildren();
    page.showCall({ layout: '2026-12' });
    page.showLobby();
    expect(readTeamsCallScreen(document)).toBe('lobby');
  });
});
