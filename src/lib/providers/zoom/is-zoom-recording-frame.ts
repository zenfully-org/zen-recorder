import type { MeetingLocation } from '@/lib/providers/types';
import { parseZoomEventsSessionId } from '@/lib/providers/zoom/parse-zoom-events-session-id';

/** Zoom Events' own pages: its host, and its lobby's routes wherever they are served. */
const EVENTS_HOST = 'events.zoom.us';
const EVENTS_PATH_RE = /^\/(e|ejl)\//;

/**
 * Whether a frame of a Zoom page records. The web client is a page of its own: its top frame
 * records. Zoom Events shows a session's meeting in a frame of its lobby (`#websdk`, at
 * `/e/sessionView/…`): that frame records, and the lobby around it and every other page of Zoom
 * Events does not, so a tab has one recorder, which the background expects. Read from a saved
 * page on 2026-12-10.
 */
export function isZoomRecordingFrame(location: MeetingLocation, top: boolean): boolean {
  if (parseZoomEventsSessionId(location) !== null) return true;
  if (location.hostname === EVENTS_HOST || EVENTS_PATH_RE.test(location.pathname)) return false;
  return top;
}
