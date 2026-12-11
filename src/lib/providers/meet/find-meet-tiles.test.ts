import { describe, expect, it } from 'vitest';
import { createFakeVideoTile } from '@/test/fakes/create-fake-video-tile';
import { findMeetTiles } from './find-meet-tiles';

function root(): HTMLElement {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  return el;
}

describe('findMeetTiles', () => {
  it('returns nothing on an empty page', () => {
    expect(findMeetTiles(root())).toEqual([]);
  });

  it('prefers tiles that carry both participant and tile-media ids', () => {
    const r = root();
    const tile = createFakeVideoTile(document, {
      participantId: 'spaces/s/devices/7',
      tileMediaId: 'm9',
      name: 'Ana Silva',
      rect: { x: 10, y: 20, width: 300, height: 200 },
      currentTime: 2.5,
    });
    const panelRow = createFakeVideoTile(document, { tileMediaId: null, withoutVideo: true });
    r.append(tile.container, panelRow.container);
    const [found, ...rest] = findMeetTiles(r);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({
      id: 'spaces/s/devices/7/m9',
      name: 'Ana Silva',
      isSelf: false,
      isShare: false,
      rect: { x: 10, y: 20, width: 300, height: 200 },
      sourceWidth: 640,
      sourceHeight: 360,
      frameKey: 2.5,
    });
    expect(found?.source).toBe(tile.video);
  });

  it('falls back to participant-only containers, ignoring ones without a video', () => {
    const r = root();
    const a = createFakeVideoTile(document, { participantId: 'p-a', tileMediaId: null });
    const b = createFakeVideoTile(document, {
      participantId: 'p-b',
      tileMediaId: null,
      withoutVideo: true,
    });
    r.append(a.container, b.container);
    expect(findMeetTiles(r).map((t) => t.id)).toEqual(['p-a#0']);
  });

  it('falls back to playing <video> elements with frames when Meet exposes no attributes', () => {
    const r = root();
    const playing = createFakeVideoTile(document, {
      participantId: null,
      tileMediaId: null,
      name: 'Bea',
    });
    const paused = createFakeVideoTile(document, {
      participantId: null,
      tileMediaId: null,
      paused: true,
    });
    const empty = createFakeVideoTile(document, {
      participantId: null,
      tileMediaId: null,
      videoWidth: 0,
    });
    const loading = createFakeVideoTile(document, {
      participantId: null,
      tileMediaId: null,
      readyState: 1,
    });
    r.append(playing.container, paused.container, empty.container, loading.container);
    const tiles = findMeetTiles(r);
    expect(tiles.map((t) => [t.id, t.name])).toEqual([['video-0', 'Bea']]);
  });

  it('detects the self-view tile through its Material ligature and keeps camera-off tiles', () => {
    const r = root();
    const self = createFakeVideoTile(document, {
      participantId: 'me',
      self: true,
      videoWidth: 0,
      videoHeight: 0,
    });
    r.append(self.container);
    expect(findMeetTiles(r)).toMatchObject([{ id: 'me/m1', isSelf: true, sourceWidth: 0 }]);
  });

  it('takes no tile for a screen share, however large: the page labels none', () => {
    const r = root();
    const share = createFakeVideoTile(document, {
      participantId: 'p1',
      tileMediaId: 'big',
      rect: { x: 0, y: 0, width: 1200, height: 700 },
    });
    const cam = createFakeVideoTile(document, {
      participantId: 'p2',
      tileMediaId: 'small',
      rect: { x: 1200, y: 0, width: 300, height: 170 },
    });
    const me = createFakeVideoTile(document, {
      participantId: 'me',
      tileMediaId: 'self',
      self: true,
      rect: { x: 1200, y: 200, width: 300, height: 170 },
    });
    r.append(share.container, cam.container, me.container);
    expect(findMeetTiles(r).map((t) => [t.id, t.isShare])).toEqual([
      ['p1/big', false],
      ['p2/small', false],
      ['me/self', false],
    ]);
  });

  it('reports no name for a tile without a label', () => {
    const r = root();
    const tile = createFakeVideoTile(document, { participantId: 'p1', name: null });
    r.append(tile.container);
    expect(findMeetTiles(r)).toMatchObject([{ id: 'p1/m1', name: null, isSelf: false }]);
  });

  it('re-resolves on every call instead of caching', () => {
    const r = root();
    const tile = createFakeVideoTile(document, { participantId: 'p1', name: 'Old' });
    r.append(tile.container);
    expect(findMeetTiles(r)[0]?.name).toBe('Old');
    const span = tile.container.querySelector('span');
    if (span) span.textContent = 'New';
    tile.set({ currentTime: 9 });
    expect(findMeetTiles(r)[0]).toMatchObject({ name: 'New', frameKey: 9 });
  });
});

describe('findMeetTiles, one other person', () => {
  it('does not take the only remote camera for a screen share', () => {
    document.body.replaceChildren();
    const r = document.createElement('div');
    document.body.append(r);
    const remote = createFakeVideoTile(document, {
      participantId: 'p2',
      rect: { x: 0, y: 0, width: 1280, height: 720 },
    });
    const me = createFakeVideoTile(document, {
      participantId: 'me',
      self: true,
      rect: { x: 1000, y: 560, width: 240, height: 135 },
    });
    r.append(remote.container, me.container);
    expect(findMeetTiles(r).map((t) => [t.id, t.isShare])).toEqual([
      ['p2/m1', false],
      ['me/m1', false],
    ]);
  });
});

describe('findMeetTiles, a camera that is off', () => {
  // Alone in a call with the camera off, a tile that dropped out left the recording with no tile
  // at all: the whole video said "No video tiles".
  it('draws a tile without a video as an initials placeholder at its place', () => {
    const r = root();
    const me = createFakeVideoTile(document, {
      participantId: 'me',
      self: true,
      name: 'Ana Silva',
      withoutVideo: true,
      rect: { x: 100, y: 50, width: 800, height: 450 },
    });
    r.append(me.container);
    expect(findMeetTiles(r)).toEqual([
      expect.objectContaining({
        id: 'me/m1',
        source: null,
        name: 'Ana Silva',
        isSelf: true,
        isShare: false,
        rect: { x: 100, y: 50, width: 800, height: 450 },
      }),
    ]);
  });

  it('takes a tile whose video is laid out with no box for a placeholder at the tile', () => {
    const r = root();
    const remote = createFakeVideoTile(document, {
      participantId: 'p2',
      hiddenVideo: true,
      rect: { x: 0, y: 0, width: 640, height: 360 },
    });
    r.append(remote.container);
    expect(findMeetTiles(r)).toMatchObject([
      { id: 'p2/m1', source: null, rect: { x: 0, y: 0, width: 640, height: 360 } },
    ]);
  });

  // Meet reuses its <video> elements: once the user stops presenting, their tile can hold a
  // hidden one (no box, no stream) before the one that plays the camera.
  it('draws a tile from its laid-out video when a hidden one comes first', () => {
    const r = root();
    const rect = { x: 63, y: 63, width: 1154, height: 650 };
    const me = createFakeVideoTile(document, {
      participantId: 'me',
      self: true,
      hiddenVideo: true,
      rect,
    });
    const camera = createFakeVideoTile(document, { participantId: 'other', rect }).video;
    if (!camera) throw new Error('the fake tile has no video');
    me.video?.after(camera);
    r.append(me.container);
    const [found, ...rest] = findMeetTiles(r);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ id: 'me/m1', isSelf: true, rect });
    expect(found?.source).toBe(camera);
  });

  it('keeps ignoring People-panel rows, which carry no tile-media id', () => {
    const r = root();
    const me = createFakeVideoTile(document, {
      participantId: 'me',
      self: true,
      withoutVideo: true,
    });
    const row = createFakeVideoTile(document, {
      participantId: 'p2',
      tileMediaId: null,
      withoutVideo: true,
    });
    r.append(me.container, row.container);
    expect(findMeetTiles(r).map((t) => t.id)).toEqual(['me/m1']);
  });
});
