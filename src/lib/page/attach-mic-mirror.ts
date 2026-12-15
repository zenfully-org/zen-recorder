import { createMicMirror, type MicMirror } from '@/lib/page/create-mic-mirror';

/** A recording, as far as its microphone goes. */
export interface MicRecording {
  micMirror: MicMirror | null;
  readonly mixer: { addTrack(track: MediaStreamTrack): void };
}

export interface AttachMicDeps {
  /** The page's window: the mirror's timers, and the document a provider reads the mute from. */
  win: {
    setInterval(handler: () => void, ms: number): number;
    clearInterval(id: number): void;
    readonly document: Document;
  };
  /** The provider's reading of the mute, for a service that mutes a track the hook never sees. */
  readMicMuted?: ((document: Document) => boolean | null) | undefined;
  /** The mirror was turned on or off: the meeting notes write the microphone's state. */
  onChange: () => void;
}

/**
 * Records the microphone `track` in `recording` through a mirror that follows the page's mute
 * (`createMicMirror`), in place of the mirror it had, which stops; the recording forgets the new
 * mirror once its track ended.
 */
export function attachMicMirror(
  recording: MicRecording,
  track: MediaStreamTrack,
  deps: AttachMicDeps,
): void {
  recording.micMirror?.dispose();
  const { win, readMicMuted } = deps;
  const mirror = createMicMirror(track, {
    setInterval: (handler, ms) => win.setInterval(handler, ms),
    clearInterval: (id) => win.clearInterval(id),
    // A mirror is always disposed before it is replaced, so this can only refer to itself.
    onEnded: () => {
      recording.micMirror = null;
    },
    ...(readMicMuted ? { isMuted: () => readMicMuted(win.document) } : {}),
    onChange: deps.onChange,
  });
  recording.micMirror = mirror;
  recording.mixer.addTrack(mirror.clone);
}
