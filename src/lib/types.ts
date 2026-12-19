/** Shared domain types used across page, content script, background and UI. Types only. */

export type RecordingState = 'idle' | 'waiting' | 'recording' | 'paused' | 'stopping';

export type StartRule = 'firstRemote' | 'onJoin';

export type LifecycleCommand = 'start' | 'pause' | 'resume' | 'stop';

export type StopReason =
  | 'command'
  | 'left-meeting'
  | 'pagehide'
  | 'connections-lost'
  | 'encoder-error'
  /** The extension took none of the recording's chunks until they filled the page's limit. */
  | 'backlog-full'
  /** The extension took the backlog that stopped the video: the next recording has video again. */
  | 'video-back';

/** Why a recording stopped that the recorder replaces at once with the next one. */
export type RestartReason = Extract<StopReason, 'encoder-error' | 'backlog-full' | 'video-back'>;

/**
 * What made the lifecycle want a recording: its start rule was met (`firstRemote`, `onJoin`),
 * Record was pressed (`command`), or it replaces a recording that stopped for a `RestartReason`.
 */
export type StartTrigger = StartRule | 'command' | RestartReason;

/**
 * Why a recording started, in the words of its meeting notes: by itself once someone else was in
 * the call (`auto-first-remote`) or once the call connected (`auto-on-join`), by Record
 * (`manual`), or at once in place of a recording that stopped: its video failed, its encoder
 * failed (audio only), the page's backlog filled up, or the extension took that backlog and the
 * video comes back.
 */
export type StartCause =
  | 'auto-first-remote'
  | 'auto-on-join'
  | 'manual'
  | 'restart-after-video-failure'
  | 'restart-after-encoder-error'
  | 'restart-after-backlog-full'
  | 'restart-after-video-back';

/**
 * Why a recording has no video: off in Options (`setting-off`), no video encoder in this browser
 * (`no-encoder`), the video pipeline could not start (`pipeline-failed`), the video failed earlier
 * in the meeting (`video-failed`), or a recording with video filled the page's backlog
 * (`backlog-full`), until the extension has taken it.
 */
export type AudioOnlyReason =
  | 'setting-off'
  | 'no-encoder'
  | 'pipeline-failed'
  | 'video-failed'
  | 'backlog-full';

/** The user's microphone in the recording: on, muted, or no microphone in the call. */
export type MicState = 'live' | 'muted' | 'not-connected';

/** 'off' = audio only; 'tiles' = composite the meeting's video tiles and screen share into a video track. */
export type VideoMode = 'off' | 'tiles';

/** Output height of the composited video (16:9, width derived). */
export type VideoHeight = 360 | 540 | 720 | 1080;

/** Axis-aligned box in CSS pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The meeting services the recorder understands. */
export type ProviderId = 'meet' | 'zoom' | 'teams';

/** A width and a height in CSS pixels (the window's inner size, the status card's size). */
export interface Size {
  width: number;
  height: number;
}

/**
 * Where the on-page status card sits: on each axis, the window edge it is docked to and its
 * distance in CSS pixels from that edge to the card's near side. Docked to the nearest edges, the
 * card keeps its place when the window grows, and opens away from them.
 */
export interface OverlayPosition {
  horizontal: 'left' | 'right';
  x: number;
  vertical: 'top' | 'bottom';
  y: number;
}

/** What the compositor can draw: a `<video>` (Meet, Teams) or a `<canvas>` (canvas-rendered galleries). */
export type TileSource = HTMLVideoElement | HTMLCanvasElement;

/** A video tile as found in the page DOM by a provider (re-resolved on every composite pass). */
export interface VideoTile {
  /** Participant id when the page exposes one, else a synthetic id derived from the element. */
  id: string;
  /** What to draw; null for a participant shown without any video element (drawn as initials). */
  source: TileSource | null;
  /** On-screen rect (viewport coordinates). */
  rect: Box;
  name: string | null;
  isSelf: boolean;
  /** The screen-share (presentation) tile. */
  isShare: boolean;
  /** Intrinsic size of the source in pixels; 0 when it has no frame (camera off). */
  sourceWidth: number;
  sourceHeight: number;
  /**
   * The region of the source (in source pixels) that shows this tile, for pages that paint several
   * participants into one shared canvas. Absent: the whole source is this tile.
   */
  crop?: Box;
  /** Changes whenever the source shows a new frame (`currentTime` for a `<video>`). */
  frameKey: number;
}

/** Video settings shared by `Settings` and `PageConfig`. */
export interface VideoSettings {
  videoMode: VideoMode;
  /** Composite frame rate (frames per second). */
  videoFps: number;
  videoHeight: VideoHeight;
  /** VP9 target bitrate in bits per second. */
  videoBitsPerSecond: number;
  /** Draw participant names on the tiles. */
  videoLabels: boolean;
  /** Experimental: make the page believe the tab is visible while recording (keeps tiles updating). */
  spoofVisibility: boolean;
}

/**
 * What a recording's meeting notes hold: none at all, the timeline without anyone's name, or the
 * timeline with the names the meeting showed. The meeting's title is kept in every mode.
 */
export type MeetingNotesMode = 'off' | 'withoutNames' | 'withNames';

export interface Settings extends VideoSettings {
  /** Start recording automatically when a call is detected. */
  autoRecord: boolean;
  /**
   * When to start, once admitted: `firstRemote` once someone else is in the call, as the page
   * counts people (muted or not; remote audio decides only where the page shows no count), or
   * `onJoin` as soon as the call is connected, even alone.
   */
  startRule: StartRule;
  /** Opus bitrate in bits per second. */
  audioBitsPerSecond: number;
  /** MediaRecorder timeslice in milliseconds (how often a chunk is persisted). */
  timesliceMs: number;
  /** Filename template. Tokens: {date} {time} {title} {code} {provider}. */
  filenameTemplate: string;
  /** Subfolder inside the browser's Downloads directory. */
  downloadSubfolder: string;
  /** Show the on-page REC overlay. */
  overlayEnabled: boolean;
  /** Debug: also save the untouched MediaRecorder output next to the remuxed file. */
  keepRawCopy: boolean;
  /** The notes file saved next to each recording. */
  meetingNotes: MeetingNotesMode;
}

export type RecordingStatus =
  | 'recording'
  | 'ended'
  | 'finalizing'
  | 'saved'
  | 'interrupted'
  | 'failed';

/**
 * Why a recording was refused rather than saved, with nothing a player could open: no chunk was
 * stored, the first chunk (the file header) is missing, or no track has a single sample.
 */
export type RecordingRefusal = 'no-chunks' | 'no-header' | 'no-samples';

/**
 * The tracks a saved file holds, each with at least one sample. A recording with video can save
 * one track: the page's muxer writes the tracks that have a sample when the recording stops, so a
 * Stop after the first frame and before the first audio sample leaves video alone, and the other
 * way round audio alone.
 */
export type FileMedia = 'video+audio' | 'video' | 'audio';

export interface RecordingMeta {
  id: string;
  /** Which service the meeting ran on; absent on recordings made before providers existed (Meet). */
  provider?: ProviderId;
  /** The provider's meeting id (Meet's `abc-defg-hij` code, a Zoom meeting number, …). */
  meetingCode: string;
  title: string;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  mimeType: string;
  micLabel?: string;
  status: RecordingStatus;
  chunkCount: number;
  byteSize: number;
  /**
   * The saved file's absolute path, set once saved through the downloads API. Show file finds the
   * download by it: Firefox's download ids hold for one browser session only.
   */
  filename?: string;
  /** Why its last save failed, in words; set to undefined once a save works. */
  error?: string | undefined;
  /**
   * Set when it was refused rather than saved: a retry reads the same chunks and refuses again.
   * Absent after a failure a retry may fix, and on recordings refused before it existed (a retry
   * stores it).
   */
  refusal?: RecordingRefusal;
  /**
   * True when its tab was lost before it ended: its file is saved, or will be, with "(recovered)".
   * Stored when its save starts, so a save that fails keeps it; absent from recordings stored
   * before that, whose status (`interrupted`) said it until the save.
   */
  recovered?: boolean;
  /** True when the file has a video track. */
  hasVideo?: boolean;
  /**
   * False when the saved file has no audio track (`FileMedia` says how). Absent before the save,
   * and on recordings saved before it was stored, whose files were taken to have audio.
   */
  hasAudio?: boolean;
  /** When the last chunk arrived; a fresh value means the page is still delivering. */
  lastChunkAt?: number;
  /** Why the page ended it; absent from recordings ended before it was stored, and recovered ones. */
  endReason?: StopReason;
  /** The meeting-events protocol of the page that recorded it; absent from older page sessions. */
  eventsProtocol?: number;
  /** From the page's end: events it numbered and the bridge acked, dropped, and not acked yet. */
  eventCount?: number;
  eventsDropped?: number;
  eventsUnsent?: number;
  /**
   * Events the background did not store, past its cap of rows per recording, and the highest seq
   * it counted, so a batch sent again counts nothing twice.
   */
  eventsCapped?: number;
  eventsCappedThrough?: number;
  /** The background's IANA time zone when it first stored the recording: the notes' times. */
  timeZone?: string;
  /** How often the page read the meeting (ms), from its announcement. */
  tickMs?: number;
  /** How the recording came to an end, as the background saw it. */
  endCause?: RecordingEndCause;
  /** Where its meeting notes stand: due once the recording is saved. */
  notesState?: NotesState;
  /** How many times writing the notes failed. */
  notesAttempts?: number;
  /** The saved notes file's absolute path. */
  notesFilename?: string;
  /** Why the notes could not be written, the last time they failed. */
  notesError?: string;
  /** How far the remux moved every timestamp to start the saved file at its first packet (ms). */
  startOffsetMs?: number;
  /** False when the file was saved as it came, without the remux. */
  remuxed?: boolean;
  /** The raw copy's absolute path, when one was saved. */
  rawFilename?: string;
  /**
   * The address of the download a save of its file started, kept until that save settles. A
   * background that stops in between (an update, a reload) leaves it, and the next attempt asks
   * Firefox about that download before it saves the file again.
   */
  downloadUrl?: string | undefined;
  /** The same for its raw copy. */
  rawDownloadUrl?: string | undefined;
  /** The same for its meeting notes. */
  notesDownloadUrl?: string | undefined;
  /** From its end: the wall time it was paused, which its file does not hold. */
  pausedMs?: number;
  /** From its announcement: why it started, why it has no video, and what it continues. */
  startCause?: StartCause;
  audioOnlyReason?: AudioOnlyReason;
  continuesRecordingId?: string;
  gapMs?: number;
}

/**
 * How a recording ended: the page sent its end (`ended`), its tab was lost and the background
 * saved it (`port-lost`), or the next background start found it unsaved (`recovered-at-startup`).
 */
type RecordingEndCause = 'ended' | 'port-lost' | 'recovered-at-startup';

/**
 * A recording's meeting notes: due (`pending`), written (`saved`), not written because the setting
 * was off (`skipped`), or the last attempt failed (`failed`).
 */
type NotesState = 'pending' | 'saved' | 'skipped' | 'failed';

/**
 * What a recording's start says beside its type, for the meeting notes' header: why it started,
 * why it has no video, and the recording of the same meeting it goes on from, with the wall time
 * between the two. Null when not known (a page session older than them).
 */
export interface RecordingStartFacts {
  cause: StartCause | null;
  /** Null with video. */
  audioOnlyReason: AudioOnlyReason | null;
  /** The previous recording in the same page and meeting, whatever ended it. */
  continuesRecordingId: string | null;
  gapMs: number | null;
}

/** The most a provider can observe of a call's people. A reading never exceeds it. */
export interface NotesCapabilities {
  /** The page counts the people in the call. */
  count: boolean;
  /** The page lists everyone in the call, not only those on screen. */
  roster: boolean;
  /** The page marks the user's own tile. */
  self: boolean;
  /** The page shows that someone shares a screen. */
  share: boolean;
  /** The page shows who shares. */
  shareBy: boolean;
}

/** A person as the meeting notes refer to one: the notes' own id, never the service's. */
export interface ParticipantRef {
  /** `p1`, `p2`, … in the order the meeting's people were first seen; the user is `p1`. */
  id: string;
  /** The name shown; null when names are not collected or the page shows none. */
  name: string | null;
  /** True for the user; null when the page cannot tell. */
  self: boolean | null;
  /** How appearances were joined into this id: the page's own key, or the name (a guess). */
  identity: 'service-id' | 'display-name';
}

/** What one meeting event says, by its type. */
export type MeetingEventBody =
  | (RecordingStartFacts & {
      type: 'recording-started';
      media: 'video' | 'audio' | null;
      /** The states at the start, so a state that never changes is still written; null: unknown. */
      mic: MicState | null;
      tabVisible: boolean | null;
      ownShare: boolean | null;
    })
  | { type: 'recording-stopped'; reason: StopReason }
  | { type: 'recording-paused' }
  /** Resumed after `pausedMs` of wall time paused, which the file does not hold. */
  | { type: 'recording-resumed'; pausedMs: number }
  /** Every connection of the call was down for a while: others' audio may be missing. */
  | { type: 'connection-lost' }
  | { type: 'connection-restored'; lostMs: number }
  /** A new bridge configured the page while it recorded: the extension was reloaded or updated. */
  | { type: 'extension-reloaded' }
  /** The user's microphone changed, as the recording hears it (written once it held a while). */
  | { type: 'mic'; state: MicState }
  /** The meeting's title changed and held a while; unread counts like "(3) " are left out. */
  | { type: 'title-changed'; title: string }
  /**
   * A signal stopped, or started again, being observed: while the tab is hidden the page may show
   * fewer people (`participants`, `tab-hidden`).
   */
  | {
      type: 'coverage-lost' | 'coverage-restored';
      signal: 'participants' | 'share' | 'all';
      reason: 'tab-hidden' | 'presence-unavailable';
    }
  /**
   * A reading of who is in the call: at the start, with what the service can show at best
   * (`capabilities`); at the stop, the last one the page answered (`stale`) when it no longer does;
   * and again when a new bridge configures the page.
   */
  | {
      type: 'roster';
      why: 'start' | 'reannounce' | 'stop';
      source: 'roster' | 'stage' | null;
      participants: ParticipantRef[];
      count: number | null;
      share: 'none' | 'unknown' | 'active';
      shareBy: ParticipantRef | null;
      stale: boolean;
      /** When the page showed it (epoch ms). */
      readAtMs: number;
      capabilities: NotesCapabilities | null;
    }
  /** Someone joined or left; `count` is how many are in the call then. */
  | {
      type: 'participant-joined' | 'participant-left';
      participant: ParticipantRef | null;
      count: number | null;
    }
  | { type: 'participant-renamed'; participant: ParticipantRef; from: string | null }
  /** The number of people changed, and the page did not show who. */
  | { type: 'participant-count'; count: number }
  /** A screen share started or ended, by whom the page names; the user's own from the browser. */
  | { type: 'share-started' | 'share-stopped'; by: ParticipantRef | null }
  /** The video failed: the recording stops, and the meeting goes on in another file, audio only. */
  | { type: 'video-failed' }
  /** The encoder failed `failures` times in a row: the recorder restarts it no more. */
  | { type: 'restarts-exhausted'; failures: number };

/**
 * One observation in the meeting, stamped in the page when it was detected, for the meeting notes.
 * `seq` counts 0, 1, 2, … per recording; a gap is an event the page dropped. `mediaMs` is where the
 * recording was in its file then (`Encoder.mediaTimeMs()`); while paused it is the pause position.
 */
export type MeetingEvent = {
  seq: number;
  /** The page's `Date.now()` at detection. */
  atMs: number;
  mediaMs: number;
  paused?: true;
} & MeetingEventBody;

/** Events the page hands over at once, in seq order. */
export interface MeetingEventBatch {
  recordingId: string;
  /** 1..200 events, seq strictly ascending, gaps allowed. */
  events: MeetingEvent[];
  /** Seqs the page dropped since its previous batch (its queue overflowed), as [from, to]. */
  droppedRanges: [number, number][];
}

/**
 * The meeting page holds as much as it may of chunks the extension has not taken (a full disk, a
 * store that keeps failing): 'audio-only' = a recording with video filled it, so the meeting
 * records audio only until the page has handed that video over; 'waiting' = nothing records until
 * the extension has taken what the page holds of the kind it would record next.
 */
export type BacklogFull = 'audio-only' | 'waiting';

/** Snapshot of what is happening in a meeting tab, mirrored to the background for the badge/popup. */
export interface TabSnapshot {
  state: RecordingState;
  provider: ProviderId;
  /** The provider's meeting id; null when the tab is not showing a meeting. */
  meetingCode: string | null;
  title: string;
  recordingId: string | null;
  recordingStartedAt: number | null;
  /** Remote audio tracks the page plays (Teams mixes everyone into one, Zoom plays one element). */
  remoteTracks: number;
  /**
   * People in the meeting besides the user, as the lifecycle counts them: the provider's count
   * of participants when it has one, else the remote audio tracks. Absent from page sessions
   * older than it.
   */
  others?: number;
  micLabel: string | null;
  connected: boolean;
  /** Number of tiles in the composited video; absent when no video is being recorded. */
  videoTiles?: number;
  /** The in-call UI is showing (false while knocking in the lobby). */
  admitted: boolean;
  /**
   * Stopped recordings whose chunks or end the page has not handed over yet (the extension took
   * none for a while): the page still claims them. Absent from page sessions older than it.
   */
  pendingRecordingIds?: string[];
  /** Absent while the page holds less than its limit, and from page sessions older than it. */
  backlogFull?: BacklogFull;
  /**
   * The encoder failed more times in a row than the recorder restarts it: nothing records until
   * Record is pressed or another meeting starts. Absent otherwise, and from older page sessions.
   */
  encoderGaveUp?: true;
  /**
   * The page is in a call (the provider reads the user admitted) whose address names no meeting
   * the provider knows: nothing records, automatically or on Record, until the provider learns the
   * address. Absent otherwise, and from older page sessions.
   */
  unknownAddress?: true;
  /**
   * The page's recorder started after the page had loaded (the add-on installed or enabled on a
   * tab already open, or allowed there later), so its hooks missed the microphone and the call the
   * page had opened: nothing records, automatically or on Record, until the tab is reloaded. Said
   * while the page names a meeting. Absent otherwise, and from older page sessions.
   */
  reloadNeeded?: true;
  /**
   * A recording with video whose audio has not started a few seconds into its file: the browser
   * runs no audio in the tab, so the file has no sound until it does. Absent otherwise, and from
   * older page sessions.
   */
  noAudio?: true;
  /**
   * The browser ended the page's microphone (unplugged, or Chrome's audio service gone) and the
   * page has opened none since: `micLabel` is null because the microphone went away, not because
   * none was found yet. Absent otherwise, and from older page sessions.
   */
  micLost?: true | undefined;
}

/** Recorder configuration pushed from the bridge into the page. */
export interface PageConfig extends VideoSettings {
  autoRecord: boolean;
  startRule: StartRule;
  audioBitsPerSecond: number;
  timesliceMs: number;
  /**
   * The meeting-events protocol the bridge speaks; the page sends `page:events` only from 1 on (an
   * older bridge answers no message it does not know, so the page would send it forever). Parsed
   * to 0 when the bridge does not say.
   */
  eventsProtocol: number;
  /** Changes with every bridge, so the page can tell a reload from a settings change. */
  bridgeId?: string;
  /** `off`: the page collects no meeting events at all. */
  meetingNotes: MeetingNotesMode;
}

export interface RecordingStartedInfo {
  /** How often the page reads the meeting (ms): how late it can stamp a change. */
  tickMs?: number;
  recordingId: string;
  provider: ProviderId;
  meetingCode: string;
  title: string;
  startedAt: number;
  mimeType: string;
  micLabel: string | null;
  /** True when the recording carries a video track. */
  hasVideo?: boolean;
  /** The meeting-events protocol the page speaks; absent from older page sessions. */
  eventsProtocol?: number;
  /**
   * Why it started, why it has no video and what it continues, as its start event says: the
   * notes' header has them even when that event never arrives. Absent from older page sessions.
   */
  startCause?: StartCause;
  audioOnlyReason?: AudioOnlyReason;
  continuesRecordingId?: string;
  gapMs?: number;
}

/**
 * What a chunk holds: a Blob, or its bytes. A page hands its bridge bytes where the bridge posts
 * them on a port that carries JSON only (Chrome's): it must write them as text at once, even in
 * `pagehide`, and a Blob can only be read later. A page of an earlier build sends Blobs.
 */
export type ChunkData = { blob: Blob } | { bytes: Uint8Array<ArrayBuffer> };

/** Which of the two a page's recorder hands over (`ChunkData`). */
export type ChunkPayload = 'blob' | 'bytes';

export type ChunkMessage = {
  recordingId: string;
  seq: number;
  /** Milliseconds since the recording started when this chunk was emitted. */
  timestampMs: number;
} & ChunkData;

export interface RecordingEndedInfo {
  recordingId: string;
  chunkCount: number;
  /** Wall time from the start to the end, pauses included. */
  durationMs: number;
  /**
   * How long the file is by the encoder's clock (`Encoder.mediaTimeMs()` at the stop): pauses are
   * not in it. Absent from a page session older than it.
   */
  mediaDurationMs?: number;
  /** Wall time the recording was paused, which the file does not hold. Absent from older pages. */
  pausedMs?: number;
  reason: StopReason;
  /**
   * The page's meeting events: how many it numbered that the bridge acked (the last acked seq + 1),
   * how many seqs below that it dropped, and how many from there on are not acked yet. Absent from
   * older page sessions and from an end the bridge sends for a page that went away.
   */
  eventCount?: number;
  eventsDropped?: number;
  eventsUnsent?: number;
  /**
   * The recording's announcement, sent again with its end. A page announces a recording once, and
   * again only while it runs it, so one announced while the bridge's Port was down and stopped
   * before it came back reaches the background only here. Absent from a page session older than it.
   */
  started?: RecordingStartedInfo;
}

/**
 * What a page that goes away still holds of one recording: the chunks the background has not
 * acked, in order, and its end (null while its stop is still under way).
 */
export interface HeldRecording {
  recordingId: string;
  chunks: ChunkMessage[];
  end: RecordingEndedInfo | null;
}

/** Everything a page hands to the bridge inside `pagehide`, the last task it runs. */
export interface PageHandover {
  recordings: HeldRecording[];
}

export interface PageLog {
  level: 'info' | 'warn' | 'error';
  message: string;
}

/**
 * The number a bridge gives each log line it relays: the bridge sends a line again until the
 * background acks its number (a Port the background dropped loses what was on its way), and the
 * background writes each one once.
 */
export interface LogReceipt {
  /** Picked when the bridge starts: a new bridge in the tab numbers its lines from 1 again. */
  bridge: string;
  seq: number;
}

/** Messages a meeting tab sends to the background over the long-lived Port. */
export type TabToBackground =
  | { type: 'hello'; snapshot: TabSnapshot }
  | { type: 'snapshot'; snapshot: TabSnapshot }
  | { type: 'recordingStarted'; info: RecordingStartedInfo }
  | { type: 'chunk'; chunk: ChunkMessage }
  | { type: 'recordingEnded'; info: RecordingEndedInfo }
  | { type: 'events'; batch: MeetingEventBatch }
  /** `at`: when the bridge got the line, the time Diagnostics keep. Both absent from older bridges. */
  | { type: 'log'; log: PageLog; at?: number | undefined; receipt?: LogReceipt | undefined }
  | { type: 'ping' };

/** Messages the background sends to a meeting tab. */
export type BackgroundToTab =
  | { type: 'ack'; recordingId: string; seq: number }
  /** The recording's end is stored: the page stops sending its end notice. */
  | { type: 'endAck'; recordingId: string }
  /** The recording's events up to `seq` are stored. */
  | { type: 'eventsAck'; recordingId: string; seq: number }
  | { type: 'command'; command: LifecycleCommand }
  | { type: 'settings'; settings: Settings }
  | { type: 'saved'; recordingId: string; filename: string; chunkCount: number; byteSize: number }
  | { type: 'error'; recordingId: string | null; message: string }
  /** The log line with this number is written: the bridge stops sending it. */
  | { type: 'logAck'; seq: number };

/** Request/response protocol between the page (MAIN world) and the bridge (ISOLATED world). */
export interface PageProtocolMap extends Record<string, (data: never) => unknown> {
  'page:ready': (data: undefined) => void;
  'page:snapshot': (data: TabSnapshot) => void;
  'page:recordingStarted': (data: RecordingStartedInfo) => void;
  'page:chunk': (data: ChunkMessage) => { ok: true };
  /** Answered once the background stored the end; the page sends it again until then. */
  'page:recordingEnded': (data: RecordingEndedInfo) => { ok: true };
  /**
   * Answered once the background stored the batch, or at once when nothing in it could be read
   * (`rejected` counts the events dropped): never an error, so the page never sends a bad batch
   * forever.
   */
  'page:events': (data: MeetingEventBatch) => { ok: true; rejected: number };
  'page:log': (data: PageLog) => void;
  /** Sent with `notifySync` inside `pagehide`: a posted message would never leave the page. */
  'page:handover': (data: PageHandover) => void;
  'bridge:configure': (data: PageConfig) => void;
  'bridge:command': (data: { command: LifecycleCommand }) => void;
  /**
   * Sent with `notifySync` from the bridge's own `pagehide`: the page hands over again, in case
   * Firefox stopped its own `pagehide` listener short. A page session older than it ignores it.
   */
  'bridge:handover': (data: undefined) => void;
}

/** Request/response protocol between popup/options pages and the background. */
export interface TabOverview {
  tabId: number;
  snapshot: TabSnapshot;
}

export interface Overview {
  tabs: TabOverview[];
  recordings: RecordingMeta[];
  settings: Settings;
}

export interface ExtensionProtocolMap {
  getOverview(): Overview;
  sendCommand(data: { tabId: number; command: LifecycleCommand }): void;
  deleteRecording(data: { id: string }): void;
  retryFinalize(data: { id: string }): void;
  showDownload(data: { id: string }): void;
  updateSettings(data: Partial<Settings>): Settings;
  /** Runs a named diagnostic in the background; a test build lets the page ask for one. */
  debugProbe(data: { name: string }): unknown;
  /** Persisted log lines from page, bridge and background (newest last). */
  getDiagnostics(): DiagnosticsEntry[];
  clearDiagnostics(): void;
}

/** One line of the persisted diagnostics log. */
export interface DiagnosticsEntry {
  at: number;
  level: 'info' | 'warn' | 'error';
  /** Where it came from: 'page', 'bridge', 'background'. */
  source: string;
  message: string;
}
