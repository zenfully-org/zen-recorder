import type { ProcessorTime } from '@/lib/page/create-audio-tap';
import type { AudioOutput } from '@/lib/page/mixer-context-options';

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
  /**
   * The colour space the browser's video encoder converts a canvas frame with, which the file is
   * tagged with; null where the encoder's own report says it (`decoderConfig.colorSpace`). E2e
   * scenario 50 decodes colour bars from a saved file with its tag, and fails, naming the
   * conversion it finds, when a browser converts otherwise.
   */
  canvasColour: VideoColorSpaceInit | null;
  /**
   * Who puts the content scripts into the tabs that were open before an install, an update or the
   * extension turned on again: Firefox does it itself at every start of the extension, Chrome
   * leaves them without (an update mid-call left the meeting tab's recorder with no bridge, and so
   * did turning the extension off and on), so the background does it there
   * (`injectContentScripts`). Neither does it for a site granted again: the background does that
   * on both.
   */
  contentScriptsAfterUpdate: 'browser' | 'background';
  /**
   * What a ScriptProcessor event's `playbackTime` says, which places the audio tap's first buffer
   * where no AudioWorklet runs (`ProcessorTime`): Gecko's graph time at the input buffer's end, or
   * Chromium's one buffer after the graph's time when the page handles the event.
   */
  processorTime: ProcessorTime;
  /**
   * What the finalize builds a recording's file from (`joinChunks`): the Blobs IndexedDB gives
   * back, files on disk in Firefox, or each chunk's bytes. Chrome kills the extension's whole
   * process ("Bad blob references in BlobRegistry::Register") for a Blob built over a stored Blob
   * whose registration it has dropped (crbug.com/392376370), which a page going away right after
   * its last chunk made happen: every later page got no content script until Chrome restarted.
   */
  storedChunks: 'blobs' | 'bytes';
  /**
   * The setting under which the browser hides WebCodecs from web pages, so a recording has no
   * video, which the Options page names: Firefox's fingerprinting protection
   * (`privacy.resistFingerprinting`, in LibreWolf and the Tor Browser by default). Null where no
   * setting does: Chrome gives every secure page WebCodecs.
   */
  webCodecsHiddenBy: 'resistFingerprinting' | null;
  /**
   * Whether the recorder's audio contexts open an output device (`mixerContextOptions`). They
   * play nothing, but Firefox runs a graph only where it can open one. Chrome closes the output
   * device of a tab muted for over 5 s and opens it again at the unmute, and a context with a
   * device stood still meanwhile, about a second the recording kept as silence: there they open
   * none.
   */
  audioOutput: AudioOutput;
  /**
   * Whether a screen share can carry sound: Chrome shares a tab's ("Also share tab audio"), and a
   * screen's on Windows and macOS; Firefox shares none. The test build's stand-in screen follows it.
   */
  shareSound: boolean;
  /**
   * Whether a hidden page's timers wake at most once a second even while the recording's audio
   * runs: Chrome throttles them unless the page made a sound in the last 30 s (a hidden page
   * without WebRTC gets one wake a minute after 5 minutes), and the recorder's contexts play to
   * no device there; Firefox keeps them at their rate while one of the page's AudioContexts runs.
   * The video's frames then also wake on the audio graph's clock (`wakeOnAudioClock`), whose
   * events keep their rate.
   */
  throttlesHiddenTimers: boolean;
}

/**
 * How Firefox's video encoder turns the canvas into YUV, up to at least Firefox 160: libyuv's
 * `ARGBToI420`, BT.601 at limited range (`ConvertToI420` in Gecko's dom/media/ImageConversion.cpp).
 * Its own report says BT.709 whatever it did (Bugzilla 2057760). The primaries and the transfer
 * are those of the sRGB canvas, BT.709's.
 */
const FIREFOX_CANVAS_COLOUR: VideoColorSpaceInit = {
  primaries: 'bt709',
  transfer: 'bt709',
  matrix: 'smpte170m',
  fullRange: false,
};

const PLATFORMS: Record<string, Platform> = {
  firefox: {
    portMessages: 'structured-clone',
    pagePortEvent: 'detail',
    remoteAudioNeedsElement: false,
    objectUrls: 'background',
    backgroundStopsWhenIdle: false,
    extensionScheme: 'moz-extension',
    canvasColour: FIREFOX_CANVAS_COLOUR,
    contentScriptsAfterUpdate: 'browser',
    processorTime: 'input-end',
    storedChunks: 'blobs',
    webCodecsHiddenBy: 'resistFingerprinting',
    audioOutput: 'device',
    shareSound: false,
    throttlesHiddenTimers: false,
  },
  chrome: {
    portMessages: 'json',
    pagePortEvent: 'ports',
    remoteAudioNeedsElement: true,
    objectUrls: 'offscreen',
    backgroundStopsWhenIdle: true,
    extensionScheme: 'chrome-extension',
    canvasColour: null,
    contentScriptsAfterUpdate: 'background',
    processorTime: 'buffer-after-dispatch',
    storedChunks: 'bytes',
    webCodecsHiddenBy: null,
    audioOutput: 'none',
    shareSound: true,
    throttlesHiddenTimers: true,
  },
};

/** The row of `browser`, WXT's build target. */
export function getPlatform(browser: string): Platform {
  const platform = PLATFORMS[browser];
  if (!platform) throw new Error(`no platform for the browser ${JSON.stringify(browser)}`);
  return platform;
}
