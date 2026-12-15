/**
 * Whether the user shares a screen from the meeting page, for the meeting notes, and the sound
 * the share carries, for the recording: a share starts when the browser hands the page its screen
 * (`getDisplayMedia`, through the hook `watch` installs), and ends with its last screen. The
 * browser fires `ended` when the user stops the share from its own controls, but a page's own
 * `track.stop()` fires nothing, so the state of the screens is read each time it is asked (every
 * tick), and the sound's each time a recording starts.
 */
import { mixesShareAudio, type ShareAudioSettings } from '@/lib/page/mixes-share-audio';

/** A shared track, as far as the notes and the recording need it. */
type Shared = Pick<MediaStreamTrack, 'readyState' | 'addEventListener' | 'removeEventListener'> & {
  getSettings(): ShareAudioSettings;
};

/** A share's sound arrives with the surface the share shows (`installDisplayMediaHook`). */
type Watch<Track> = (
  onScreen: (screen: Track) => void,
  onAudio: (audio: Track, surface: string | undefined) => void,
) => (() => void) | null;

/** Where a share's sound goes: the running recording's mixer, if a recording runs. */
export interface ShareAudioOutlet<Track> {
  mixer(): { addTrack(track: Track): void } | undefined;
  log(level: 'warn', message: string): void;
}

/**
 * Installs the page's share hook through `watch` (which returns its uninstall, null where the page
 * cannot share); `onChange` when a share starts, or the browser ended a screen. A share's sound
 * that `mixesShareAudio` takes joins the running recording at once, and each recording started
 * while it lasts (`audioTracks`); any other is left out, with one line that says why.
 */
export function createOwnShares<Track extends Shared>(
  watch: Watch<Track> | undefined,
  onChange: () => void,
  outlet: ShareAudioOutlet<Track>,
) {
  const screens = new Set<Track>();
  const sounds = new Set<Track>();
  const live = (tracks: Set<Track>) => {
    for (const track of [...tracks]) if (track.readyState === 'ended') tracks.delete(track);
    return [...tracks];
  };
  const uninstall =
    watch?.(
      (screen) => {
        screens.add(screen);
        screen.addEventListener('ended', onChange);
        onChange();
      },
      (audio, surface) => {
        if (!mixesShareAudio(surface, audio.getSettings())) {
          outlet.log(
            'warn',
            `the shared ${surface === 'window' ? 'window' : 'screen'}'s sound is left out of the recording: it holds this page's own sound, which the recording has already`,
          );
          return;
        }
        sounds.add(audio);
        outlet.mixer()?.addTrack(audio);
      },
    ) ?? null;

  return {
    /** The user shares a screen now; null where the recorder cannot see the page share. */
    active(): boolean | null {
      if (uninstall === null) return null;
      return live(screens).length > 0;
    },
    /** The sound of the shares that last, for a recording that starts. */
    audioTracks(): Track[] {
      return live(sounds);
    },
    dispose(): void {
      uninstall?.();
      for (const screen of screens) screen.removeEventListener('ended', onChange);
      screens.clear();
      sounds.clear();
    },
  };
}
