/**
 * What the person recording reads when a meeting tab cannot record as it should, a fault that
 * lasts and that the snapshot says: the page holds as much as it may of what could not be saved
 * yet (`backlogFull`), a recording's audio has not started (`noAudio`), the recorder gave up on a
 * broken encoder (`encoderGaveUp`), the call's address names no meeting the recorder knows
 * (`unknownAddress`), or the recorder started after the page loaded and only a reload makes it
 * record (`reloadNeeded`). A few words, the whole of it, the toast that tells it once, and the toolbar
 * button's title. The status card, the popup and the toolbar say it in the same words.
 */
import type { BacklogFull, TabSnapshot } from '@/lib/types';

/** Which fault a tab shows, from the least to the most pressing. */
export type TabAlertKind =
  | BacklogFull
  | 'no-audio'
  | 'encoder-gave-up'
  | 'unknown-address'
  | 'reload-needed';

export interface TabAlert {
  kind: TabAlertKind;
  /**
   * How pressing it is: 1 the video stopped, 2 the recording has no sound, 3 nothing records until
   * the extension takes what the page holds, 4 nothing records until the person presses Record,
   * 5 nothing records in this call at all, 6 nothing records in this tab until it is reloaded.
   * Where only one fault can show, the more pressing one does.
   */
  severity: number;
  /** True when nothing records while it lasts: the tab says "Not recording", not its state. */
  nothingRecords: boolean;
  label: string;
  detail: string;
  toast: string;
  /** The toolbar button's title. The button is the browser's, not the tab's: it names no tab. */
  toolbar: string;
}

const ALERTS: Record<TabAlertKind, Omit<TabAlert, 'kind'>> = {
  'audio-only': {
    severity: 1,
    nothingRecords: false,
    label: 'Audio only',
    detail:
      'The video stopped: this tab holds as much as it can of a recording that could not be saved yet. The rest of the meeting records audio only. Keep this tab open until it is saved.',
    toast:
      'Zen Recorder: the video stopped, because this tab holds as much as it can of a recording that could not be saved yet. The rest of the meeting records audio only; keep this tab open until it is saved.',
    toolbar:
      'Zen Recorder: audio only. The video stopped: a meeting tab holds as much as it can of a recording that could not be saved yet. The rest of the meeting records audio only. Keep that tab open until it is saved.',
  },
  'no-audio': {
    severity: 2,
    nothingRecords: false,
    label: 'No audio',
    detail:
      "The audio has not started: the browser runs no sound in this tab, so only the video records. Check the computer's sound output, then reload this tab.",
    toast:
      "Zen Recorder: the recording has no audio, because the browser runs no sound in this tab. Check the computer's sound output, then reload this tab.",
    toolbar:
      "Zen Recorder: no audio. The audio has not started in a meeting tab: the browser runs no sound there, so only the video records. Check the computer's sound output, then reload that tab.",
  },
  waiting: {
    severity: 3,
    nothingRecords: true,
    label: 'Waiting for space',
    detail:
      'Nothing records: this tab holds as much as it can of recordings that could not be saved yet. Keep this tab open until they are.',
    toast:
      'Zen Recorder: nothing records now, because this tab holds as much as it can of recordings that could not be saved yet. Keep this tab open until they are.',
    toolbar:
      'Zen Recorder: waiting for space. Nothing records: a meeting tab holds as much as it can of recordings that could not be saved yet. Keep that tab open until they are.',
  },
  'encoder-gave-up': {
    severity: 4,
    nothingRecords: true,
    label: 'Recording failed',
    detail:
      'Nothing records: the recording failed several times in a row, and the recorder stopped trying so as not to leave a trail of broken files. The Diagnostics log says why. Press Record to try again.',
    toast:
      'Zen Recorder: the recording failed several times in a row, so nothing records now. Press Record to try again.',
    toolbar:
      'Zen Recorder: recording failed. Nothing records: the recording failed several times in a row in a meeting tab, and the recorder stopped trying. Press Record there to try again.',
  },
  'unknown-address': {
    severity: 5,
    nothingRecords: true,
    label: 'Unknown address',
    detail:
      "Nothing records: this call's address is new to Zen Recorder, so it cannot tell which meeting this is. Check for an update, or report it with the Diagnostics log.",
    toast:
      'Zen Recorder: nothing records in this call, because its address is new to Zen Recorder. Check for an update.',
    toolbar:
      'Zen Recorder: unknown address. Nothing records: a meeting tab is in a call whose address is new to Zen Recorder. Check for an update.',
  },
  'reload-needed': {
    severity: 6,
    nothingRecords: true,
    label: 'Reload needed',
    detail:
      'Nothing records: Zen Recorder started after this page loaded, so it cannot hear the call. Reload this tab to record its calls; a call in progress has to be joined again.',
    toast:
      'Zen Recorder: nothing records in this tab, because Zen Recorder started after the page loaded. Reload the tab to record its calls.',
    toolbar:
      'Zen Recorder: reload needed. Nothing records: a meeting tab was open before Zen Recorder started in it. Reload that tab to record its calls.',
  },
};

/** The fault the tab shows: the one that leaves the person the least to do. */
function kindOf(snapshot: AlertFaults): TabAlertKind | undefined {
  // Nothing records in this tab until it is reloaded, and the reload reads the address anew.
  if (snapshot.reloadNeeded) return 'reload-needed';
  // Nothing records in this call whatever the person does here.
  if (snapshot.unknownAddress) return 'unknown-address';
  // The person can act on it now: Record tries again. A full backlog waits for the disk.
  if (snapshot.encoderGaveUp) return 'encoder-gave-up';
  // A file without sound loses more of the meeting than one without video.
  if (snapshot.noAudio && snapshot.backlogFull !== 'waiting') return 'no-audio';
  return snapshot.backlogFull;
}

/** What the words read of a tab's snapshot. */
export type AlertFaults = Pick<
  TabSnapshot,
  'backlogFull' | 'noAudio' | 'encoderGaveUp' | 'unknownAddress' | 'reloadNeeded'
>;

export function describeTabAlert(snapshot: AlertFaults): TabAlert | null {
  const kind = kindOf(snapshot);
  return kind ? { kind, ...ALERTS[kind] } : null;
}
