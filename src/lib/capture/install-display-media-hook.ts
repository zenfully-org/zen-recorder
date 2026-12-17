/**
 * Wraps `navigator.mediaDevices.getDisplayMedia` so the recorder knows when the user shares a
 * screen from the meeting page, on every service: the meeting notes say when the user's own share
 * started and stopped, which no service's page shows reliably, and the recording takes the sound
 * a share carries (Chrome's "Also share tab audio"), which the others hear. The wrapper is a Proxy over the
 * browser's function, so the page sees the same name, length and native `toString`, and gets the
 * browser's own answer, refusals included. It goes where the method lives (`findPropertyOwner`:
 * `MediaDevices.prototype` in a browser), so a script that patches the prototype later still runs.
 * Installed at document_start, before the page's scripts, and after the test builds' stand-in
 * screen, which it then wraps like the browser's own.
 */
import { findPropertyOwner } from './find-property-owner';

/** A shared track, as far as the hook reads it: the picture's settings name what was shared. */
interface SharedTrack {
  getSettings(): { displaySurface?: string };
}

/** A shared stream, as far as the hook reads it. */
type Shared<Track> = Promise<{ getVideoTracks(): Track[]; getAudioTracks(): Track[] }>;

/** Where the page looks `getDisplayMedia` up. */
interface DisplayMedia<Track> {
  getDisplayMedia?: (...args: never[]) => Shared<Track>;
}

export interface DisplayMediaHookHandle {
  uninstall(): void;
}

/**
 * Reports each video track a share starts with (`onScreen`), and each audio track (`onAudio`) with
 * the surface its picture shows (`displaySurface`: `browser` for a tab, `window`, `monitor`), once
 * the browser resolved the call. Null where the page has no `getDisplayMedia` (an insecure page, a
 * browser without it).
 */
export function installDisplayMediaHook<Track extends SharedTrack>(
  mediaDevices: DisplayMedia<Track> | undefined,
  onScreen: (track: Track) => void,
  onAudio: (track: Track, surface: string | undefined) => void,
): DisplayMediaHookHandle | null {
  const original = mediaDevices?.getDisplayMedia;
  if (mediaDevices === undefined || typeof original !== 'function') return null;
  const owner = findPropertyOwner(mediaDevices, 'getDisplayMedia');
  const patched = new Proxy(original, {
    apply(target, thisArg, args) {
      const result: Shared<Track> = Reflect.apply(target, thisArg, args);
      result
        .then((stream) => {
          const screens = stream.getVideoTracks();
          for (const track of screens) onScreen(track);
          const surface = screens[0]?.getSettings().displaySurface;
          for (const track of stream.getAudioTracks()) onAudio(track, surface);
        })
        .catch(() => {
          /* The page handles a refused share itself; there is no screen to report. */
        });
      return result;
    },
  });
  const define = (value: typeof original) =>
    Object.defineProperty(owner, 'getDisplayMedia', {
      configurable: true,
      writable: true,
      value,
    });
  define(patched);
  return {
    uninstall: () => {
      if (Reflect.get(owner, 'getDisplayMedia') === patched) define(original);
    },
  };
}
