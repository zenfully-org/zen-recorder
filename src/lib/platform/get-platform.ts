/**
 * What the recorder does differently in each browser it is built for. The code is one: WXT builds
 * it once per browser, each entrypoint reads its row here once (`import.meta.env.BROWSER`, a
 * constant of the build), and hands the modules the options that follow from it. No module reads
 * the browser's name, so a new browser is a new row and the adapters its row names.
 */
export interface Platform {
  /**
   * How a `runtime.Port` carries a message: a structured clone (Firefox: Blobs and bytes as they
   * are), or JSON (Chrome: bytes must be written as text, `encodePortMessage`, and a Blob cannot be
   * read in time, so the page hands the bridge bytes).
   */
  portMessages: 'structured-clone' | 'json';
  /**
   * How the bridge hands the page's recorder its private `MessagePort`: as a `CustomEvent`'s
   * detail, which every Firefox page session reads, or in a `MessageEvent`'s `ports`, since Chrome
   * does not carry a detail's port from the content script's world into the page's.
   */
  pagePortEvent: 'detail' | 'ports';
  /**
   * Whether Web Audio hears a remote WebRTC track only while a media element plays it (Chromium,
   * crbug 121673): the mixer then plays each track on a muted element of its own.
   */
  remoteAudioNeedsElement: boolean;
  /**
   * Where the object URLs the downloads API saves files from are made: in the background (an
   * event page has `URL.createObjectURL`), or in an offscreen document (a service worker has none).
   */
  objectUrls: 'background' | 'offscreen';
  /**
   * Whether the background stops 30 s after its last event or extension API call even while it
   * still works (a service worker), so long work keeps it alive with calls of its own.
   */
  backgroundStopsWhenIdle: boolean;
  /** The scheme of the extension's own files, which the page loads the audio tap's module from. */
  extensionScheme: 'moz-extension' | 'chrome-extension';
}

const PLATFORMS: Record<string, Platform> = {
  firefox: {
    portMessages: 'structured-clone',
    pagePortEvent: 'detail',
    remoteAudioNeedsElement: false,
    objectUrls: 'background',
    backgroundStopsWhenIdle: false,
    extensionScheme: 'moz-extension',
  },
  chrome: {
    portMessages: 'json',
    pagePortEvent: 'ports',
    remoteAudioNeedsElement: true,
    objectUrls: 'offscreen',
    backgroundStopsWhenIdle: true,
    extensionScheme: 'chrome-extension',
  },
};

/** The row of `browser`, WXT's build target. */
export function getPlatform(browser: string): Platform {
  const platform = PLATFORMS[browser];
  if (!platform) throw new Error(`no platform for the browser ${JSON.stringify(browser)}`);
  return platform;
}
