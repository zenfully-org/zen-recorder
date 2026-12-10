/** The session's frame: `/e/sessionView/<event id>`, the session in its `sessionId` parameter. */
const SESSION_VIEW_RE = /^\/e\/sessionView\/([\w-]{8,64})\/?$/;
const ID_RE = /^[\w-]{8,64}$/;

/**
 * The meeting a Zoom Events session's frame holds, or null. Zoom Events (events.zoom.us) shows a
 * session in a frame of its lobby, Zoom's Meeting SDK drawing the web client's call screen at
 * `/e/sessionView/<event id>?sessionId=<session id>`, the address the SDK also leaves to. The
 * meeting is the session; an event whose frame names none is one meeting itself. Read from a
 * saved page on 2026-12-10 (the lobby's bundle builds the address).
 */
export function parseZoomEventsSessionId(location: {
  pathname: string;
  search: string;
}): string | null {
  const eventId = SESSION_VIEW_RE.exec(location.pathname)?.[1];
  if (eventId === undefined) return null;
  const sessionId = new URLSearchParams(location.search).get('sessionId');
  if (sessionId === null) return eventId;
  return ID_RE.test(sessionId) ? sessionId : null;
}
