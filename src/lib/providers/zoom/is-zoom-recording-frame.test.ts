import { describe, expect, it } from 'vitest';
import { isZoomRecordingFrame } from './is-zoom-recording-frame';

const location = (hostname: string, pathname: string, search = '') => ({
  hostname,
  pathname,
  search,
  hash: '',
});
const SESSION_FRAME = location(
  'events.zoom.us',
  '/e/sessionView/Zk3vQm8xTnWp2Lr7Yc1Hgg',
  '?sessionId=Qa9-Ue4_Rt6yPo2iLk8JhA',
);

describe('isZoomRecordingFrame', () => {
  it.each([
    // The web client is a page of its own: its frames are none of the call's.
    [location('app.zoom.us', '/wc/86866414938/join'), true, true],
    [location('app.zoom.us', '/wc/86866414938/join'), false, false],
    [location('acme.zoom.us', '/wc/86866414938/join'), true, true],
    [location('app.zoom.us', '/wc/home'), true, true],
    // Zoom Events shows a session's meeting in a frame of its lobby: that frame records, in the
    // lobby or opened on its own.
    [SESSION_FRAME, false, true],
    [SESSION_FRAME, true, true],
    // The lobby around it does not, so a tab has one recorder: the attendee's link, the lobby a
    // browser opens, and every other page of Zoom Events.
    [
      location('events.zoom.us', '/ejl/AbC0dEf_gHi-jKl/sessions/Qa9-Ue4_Rt6yPo2iLk8JhA'),
      true,
      false,
    ],
    [location('events.zoom.us', '/e/browserlobby/Zk3vQm8xTnWp2Lr7Yc1Hgg/sessions/x'), true, false],
    [location('events.zoom.us', '/'), true, false],
    [location('events.zoom.us', '/e/sessionView/'), false, false],
    // The lobby's routes wherever they are served (the test pages serve them at a Zoom address).
    [location('app.zoom.us', '/ejl/AbC0dEf_gHi-jKl'), true, false],
    [location('app.zoom.us', '/e/browserlobby/Zk3vQm8xTnWp2Lr7Yc1Hgg/join/x'), true, false],
  ])('%j, top frame %j → %j', (where, top, expected) => {
    expect(isZoomRecordingFrame(where, top)).toBe(expected);
  });
});
