/**
 * Microsoft Teams on the web (work, personal and the light meeting page of anonymous guests).
 * What differs from Meet, verified live in Firefox:
 *   - Only the join routes have the meeting in the URL, so the call UI says whether the page is a
 *     meeting: the pre-join, connecting and lobby screens, then the call screen.
 *   - Media is connected in the lobby already and all remote audio arrives as ONE mixed track, so
 *     admission and the number of participants come from the DOM.
 *   - Muting does not touch the track `getUserMedia` returned: the mute state is read from the UI.
 *     A state the UI shows that this version does not know records the microphone (losing the
 *     user's voice is worse than recording it while muted) and is named for Diagnostics.
 *   - Who is in the call, and who shares, comes from the call screen's tiles by name.
 *   - Teams redraws its call UI now and then (the toolbar moved to the app's header in 2026-12):
 *     a page that shows none of the screens the provider knows while its media is connected and
 *     plays remote audio is a call all the same, recorded by its media, and says so.
 */
import { installWebRtcCapture } from '@/lib/capture/install-web-rtc-capture';
import { findTeamsTiles } from '@/lib/providers/teams/find-teams-tiles';
import { parseTeamsMeetingId } from '@/lib/providers/teams/parse-teams-meeting-id';
import { readTeamsCallScreen } from '@/lib/providers/teams/read-teams-call-screen';
import { readTeamsMicState } from '@/lib/providers/teams/read-teams-mic-state';
import { readTeamsPresence } from '@/lib/providers/teams/read-teams-presence';
import { readTeamsRosterCount } from '@/lib/providers/teams/read-teams-roster-count';
import { teamsTitleFromDocumentTitle } from '@/lib/providers/teams/teams-title-from-document-title';
import type {
  MediaCapture,
  MeetingLocation,
  MeetingProvider,
  MeetingState,
} from '@/lib/providers/types';

/** The id of a call whose URL does not name the meeting (a signed-in call). */
const UNNAMED_CALL_ID = 'teams-call';

/** What a call by its media lacked, for Diagnostics: the screens `readTeamsCallScreen` knows. */
const UNKNOWN_LAYOUT =
  'no pre-join, connecting or lobby screen, and no call toolbar with a hang-up button';

interface KnownCall {
  id: string;
  title: string;
  admitted: boolean;
  /** Recognized by its media alone, on a screen the provider does not know. */
  byMedia?: true;
}

export function createTeamsProvider(): MeetingProvider {
  let capture: MediaCapture | null = null;
  /** The call the page is showing, or showed last while its media is still connected. */
  let call: KnownCall | null = null;
  let micMuted: boolean | null = null;

  /**
   * A call on a screen this version does not know, which the media shows (connected, with remote
   * audio), as long as the page shows no other call; null otherwise.
   */
  const findCallByMedia = (location: MeetingLocation, title: string): KnownCall | null => {
    if (capture === null || call?.admitted || !capture.anyConnected()) return null;
    if (capture.remoteAudioTracks().length === 0) return null;
    const id = parseTeamsMeetingId(location) ?? call?.id ?? UNNAMED_CALL_ID;
    return { id, title, admitted: true, byMedia: true };
  };

  /**
   * A page that shows no screen the provider knows: the call the user went away from (to the chat
   * or the calendar), the call on a screen Teams redrew, or no call at all.
   */
  const readCallOffScreen = (location: MeetingLocation, title: string): MeetingState => {
    call = findCallByMedia(location, title) ?? call;
    const live = capture?.anyConnected() ?? false;
    // Teams is one app: the user can open the chat or the calendar while the call goes on
    // somewhere off screen. A call they were admitted to lasts as long as its media does.
    if (call?.admitted && live) {
      return {
        meetingId: call.id,
        title: call.title,
        admitted: true,
        remoteParticipants: null,
        ...(call.byMedia ? { unknownLayout: UNKNOWN_LAYOUT } : {}),
      };
    }
    call = null;
    micMuted = null;
    return { meetingId: null, title, admitted: false, remoteParticipants: null };
  };

  /** The microphone button's state, for Diagnostics, when it is one this version does not know. */
  const readUnknownMic = (document: Document): Pick<MeetingState, 'unknownMicState'> => {
    const mic = readTeamsMicState(document);
    return mic?.kind === 'unknown' ? { unknownMicState: mic.state } : {};
  };

  return {
    id: 'teams',
    readMeeting({ location, document }) {
      const screen = readTeamsCallScreen(document);
      const title = teamsTitleFromDocumentTitle(document.title);
      if (screen === 'none') return readCallOffScreen(location, title);
      const admitted = screen === 'call';
      // The URL names the meeting on the join routes only; once known, the id stays for the call.
      call = { id: parseTeamsMeetingId(location) ?? call?.id ?? UNNAMED_CALL_ID, title, admitted };
      const roster = admitted ? readTeamsRosterCount(document) : null;
      return {
        meetingId: call.id,
        title,
        admitted,
        // The badge counts the user too. Without it the mixed remote track decides (always 1).
        remoteParticipants: roster === null ? null : Math.max(0, roster - 1),
        ...(admitted ? readUnknownMic(document) : {}),
      };
    },
    readMicMuted(document) {
      const mic = readTeamsMicState(document);
      // While the call is off screen there is no microphone button, and while Teams switches the
      // microphone the button says neither way: keep what it said last.
      if (mic === null || mic.kind === 'pending') return micMuted;
      micMuted = mic.kind === 'unknown' ? null : mic.kind === 'muted';
      return micMuted;
    },
    findTiles: findTeamsTiles,
    readPresence: ({ document }) => readTeamsPresence(document),
    // The People badge counts everyone, but only the tiles on the stage name anyone.
    notesCapabilities: { count: true, roster: false, self: true, share: true, shareBy: true },
    installCapture(win, listener) {
      capture = installWebRtcCapture(win, listener);
      return capture;
    },
  };
}
