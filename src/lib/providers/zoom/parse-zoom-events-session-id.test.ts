import { describe, expect, it } from 'vitest';
import { parseZoomEventsSessionId } from './parse-zoom-events-session-id';

const EVENT = 'Zk3vQm8xTnWp2Lr7Yc1Hgg';
const SESSION = 'Qa9-Ue4_Rt6yPo2iLk8JhA';

describe('parseZoomEventsSessionId', () => {
  it.each([
    // The session's frame, as the lobby opens it and as Zoom's Meeting SDK leaves to.
    [`/e/sessionView/${EVENT}`, `?sessionId=${SESSION}`, SESSION],
    [`/e/sessionView/${EVENT}`, `?sessionId=${SESSION}&brandingDomain=events.example.com`, SESSION],
    [`/e/sessionView/${EVENT}/`, `?brandingDomain=x&sessionId=${SESSION}`, SESSION],
    // An event of one session, with none named: the event is the meeting.
    [`/e/sessionView/${EVENT}`, '', EVENT],
    // Not a session's frame: the lobby around it, the attendee's link, the web client.
    ['/e/sessionView/', `?sessionId=${SESSION}`, null],
    [`/e/browserlobby/${EVENT}/sessions/${SESSION}`, '', null],
    [`/ejl/AbC0dEf_gHi-jKl/sessions/${SESSION}`, '', null],
    ['/wc/86866414938/join', '', null],
    [`/x/e/sessionView/${EVENT}`, `?sessionId=${SESSION}`, null],
    // Not an id: a session id the page did not fill in is no meeting.
    [`/e/sessionView/${EVENT}`, '?sessionId=', null],
    [`/e/sessionView/${EVENT}`, '?sessionId=a%20b', null],
    ['/e/sessionView/short', '', null],
    [`/e/sessionView/${EVENT}.html`, '', null],
  ])('%j%j → %j', (pathname, search, expected) => {
    expect(parseZoomEventsSessionId({ pathname, search })).toBe(expected);
  });
});
