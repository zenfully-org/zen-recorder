import { describe, expect, it } from 'vitest';
import type { CallWindow, MeetingWindow } from '@/lib/providers/types';
import type { VideoTile } from '@/lib/types';
import { readPlaceholderTile } from '@/lib/video/read-placeholder-tile';
import { findCallTiles } from './find-call-tiles';

const tile = (id: string): VideoTile =>
  readPlaceholderTile({ id, name: null, isSelf: false, element: document.createElement('div') });

const pageTile = tile('on the page');
const windowTile = tile('in the window');
const windowDocument = document.implementation.createHTMLDocument('');
const emptyDocument = document.implementation.createHTMLDocument('');
const window = (doc: Document): CallWindow => ({
  document: doc,
  innerWidth: 800,
  innerHeight: 600,
});

/** The page's tiles are on its own document, the window's on its document. */
const findTiles = (root: ParentNode): VideoTile[] =>
  root === document ? [pageTile] : root === windowDocument ? [windowTile] : [];

const page = (pictureInPicture?: { window: CallWindow | null }): MeetingWindow => ({
  document,
  innerWidth: 1280,
  innerHeight: 720,
  ...(pictureInPicture ? { documentPictureInPicture: pictureInPicture } : {}),
});

const onThePage = { tiles: [pageTile], viewport: { width: 1280, height: 720 } };

describe('findCallTiles', () => {
  it.each([
    ['a browser without Document Picture-in-Picture (Firefox)', page(), onThePage],
    ['no picture-in-picture window open', page({ window: null }), onThePage],
    [
      'a picture-in-picture window with no tiles in it (the page kept them)',
      page({ window: window(emptyDocument) }),
      onThePage,
    ],
    [
      'the tiles moved into the picture-in-picture window: its tiles, in its size',
      page({ window: window(windowDocument) }),
      { tiles: [windowTile], viewport: { width: 800, height: 600 } },
    ],
  ])('%s', (_label, win, expected) => {
    expect(findCallTiles(win, findTiles)).toEqual(expected);
  });
});
