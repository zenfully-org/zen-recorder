/**
 * `createPageSession` with the call in a picture-in-picture window: Meet in Chrome shows it in a
 * Document Picture-in-Picture window, from its "Open picture-in-picture" or when the person
 * switches tabs. The tiles move there, and the call controls and the people badge stay on the page.
 * The session reads the call from both, and records the tiles from the window, in its size.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallWindow } from '@/lib/providers/types';
import { readPlaceholderTile } from '@/lib/video/read-placeholder-tile';
import { createFakeMeetingProvider } from '@/test/fakes/create-fake-meeting-provider';
import { setupPageSession as setup } from '@/test/page-session-harness';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('createPageSession, a call shown in a picture-in-picture window', () => {
  const callWindow = (doc: Document): CallWindow => ({
    document: doc,
    innerWidth: 800,
    innerHeight: 600,
  });

  it('records a call whose tiles Meet moved into the window, admitted', async () => {
    const pictureInPicture: { window: CallWindow | null } = { window: null };
    const { session, admit, startInCall } = setup({ lobby: true, pictureInPicture });
    admit();
    const windowDocument = document.implementation.createHTMLDocument('');
    windowDocument.body.append(...document.querySelectorAll('[data-tile-media-id]'));
    pictureInPicture.window = callWindow(windowDocument);
    await startInCall();
    expect(session.getSnapshot()).toMatchObject({ state: 'recording', admitted: true });
  });

  it("composites the window's tiles in the window's size while it holds them", async () => {
    const { provider, page } = createFakeMeetingProvider();
    const windowDocument = document.implementation.createHTMLDocument('');
    const inWindow = [
      readPlaceholderTile({ id: 'w', name: null, isSelf: false, element: windowDocument.body }),
    ];
    provider.findTiles = (root) => (root === windowDocument ? inWindow : page.tiles);
    const pictureInPicture: { window: CallWindow | null } = { window: null };
    const { tileFinders, startInCall } = setup({
      provider,
      probe: { codec: 'vp9' },
      pictureInPicture,
    });
    await startInCall();
    const findTiles = tileFinders[0];
    expect(findTiles?.()).toEqual({ tiles: page.tiles, viewport: { width: 1280, height: 720 } });
    pictureInPicture.window = callWindow(windowDocument);
    expect(findTiles?.()).toEqual({ tiles: inWindow, viewport: { width: 800, height: 600 } });
    pictureInPicture.window = null;
    expect(findTiles?.()).toEqual({ tiles: page.tiles, viewport: { width: 1280, height: 720 } });
  });
});
