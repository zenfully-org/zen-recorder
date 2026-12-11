/**
 * Google Meet. The meeting is identified by the code in the URL (`/abc-defg-hij`, or
 * `/meet/abc-defg-hij`, where Meet opens some meetings), admission by the in-call UI, the people
 * in the call by the page's people count, audio by Meet's WebRTC peer connections, and tiles by
 * Meet's data attributes. The mute by the microphone button: Meet in Firefox sets
 * `enabled = false` on the microphone track, but Meet in Chrome mutes a processed copy and leaves
 * the track the recorder follows on. Who is in the call comes from the tiles' participant ids.
 */
import { installWebRtcCapture } from '@/lib/capture/install-web-rtc-capture';
import { findMeetTiles } from '@/lib/providers/meet/find-meet-tiles';
import { meetingTitleFromDocumentTitle } from '@/lib/providers/meet/meeting-title-from-document-title';
import { parseMeetingCode } from '@/lib/providers/meet/parse-meeting-code';
import { readDomHints } from '@/lib/providers/meet/read-dom-hints';
import { readMeetMicMuted } from '@/lib/providers/meet/read-meet-mic-muted';
import { readMeetParticipantCount } from '@/lib/providers/meet/read-meet-participant-count';
import { readMeetPresence } from '@/lib/providers/meet/read-meet-presence';
import type { MeetingProvider } from '@/lib/providers/types';

export interface MeetProviderDeps {
  /** A monotonic clock, in milliseconds. */
  now: () => number;
}

/**
 * How long after admission a missing people badge, or one that reads 0, still means nobody else is
 * in the call. Meet draws the badge after the call screen: none, then 0, then the count, 1-2 s after
 * admission (2026-12-11). Past this, a call that shows no badge leaves the count to the remote
 * audio, as a page that never shows one does: a recording that starts early rather than never.
 */
const BADGE_GRACE_MS = 10_000;

export function createMeetProvider(deps: MeetProviderDeps): MeetingProvider {
  /** When the user was let into the call this provider sees, null while outside one. */
  let admittedAt: number | null = null;

  /** The people besides the user: the badge's count, 0 while it is still to come, null after. */
  const others = (people: number | null, since: number): number | null => {
    if (people !== null) return people - 1;
    return deps.now() - since < BADGE_GRACE_MS ? 0 : null;
  };

  return {
    id: 'meet',
    readMeeting({ location, document }) {
      const meetingId = parseMeetingCode(location.pathname);
      const { admitted } = readDomHints(document);
      admittedAt = admitted ? (admittedAt ?? deps.now()) : null;
      // Remote audio tracks cannot tell: Meet connects its audio slots before anyone joins.
      return {
        meetingId,
        title: meetingTitleFromDocumentTitle(document.title, meetingId),
        admitted,
        remoteParticipants:
          admittedAt === null ? null : others(readMeetParticipantCount(document), admittedAt),
      };
    },
    readMicMuted: readMeetMicMuted,
    findTiles: findMeetTiles,
    readPresence({ location, document }) {
      const inCall =
        parseMeetingCode(location.pathname) !== null && readDomHints(document).admitted;
      return inCall ? readMeetPresence(document, readMeetParticipantCount(document)) : null;
    },
    // The people badge counts everyone and the self view marks the user; no list of everyone, and
    // no marker of a presentation has been verified.
    notesCapabilities: { count: true, roster: false, self: true, share: false, shareBy: false },
    installCapture: installWebRtcCapture,
  };
}
