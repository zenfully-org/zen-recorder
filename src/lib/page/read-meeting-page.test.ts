import { describe, expect, it } from 'vitest';
import type { CallWindow, MeetingWindow } from '@/lib/providers/types';
import { readMeetingPage } from './read-meeting-page';

const location = { hostname: 'meet.google.com', pathname: '/abc-defg-hij', search: '', hash: '' };
const windowDocument = document.implementation.createHTMLDocument('');
const pictureInPicture: CallWindow = {
  document: windowDocument,
  innerWidth: 800,
  innerHeight: 600,
};

const page = (documentPictureInPicture?: { window: CallWindow | null }): MeetingWindow => ({
  document,
  innerWidth: 1280,
  innerHeight: 720,
  ...(documentPictureInPicture ? { documentPictureInPicture } : {}),
});

describe('readMeetingPage', () => {
  it.each([
    ['a browser without Document Picture-in-Picture (Firefox)', page(), { location, document }],
    ['no picture-in-picture window open', page({ window: null }), { location, document }],
    [
      'a picture-in-picture window open: its document too',
      page({ window: pictureInPicture }),
      { location, document, pictureInPicture: windowDocument },
    ],
  ])('%s', (_label, win, expected) => {
    expect(readMeetingPage(win, location)).toEqual(expected);
  });
});
