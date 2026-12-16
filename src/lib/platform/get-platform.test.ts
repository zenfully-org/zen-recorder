/**
 * Everything the recorder does differently in one browser, in one table. A browser the build does
 * not know throws: its build would otherwise run with another browser's choices.
 */
import { getPlatform } from './get-platform';

describe('getPlatform', () => {
  it('keeps Firefox on the paths every earlier release took', () => {
    expect(getPlatform('firefox')).toEqual({
      portMessages: 'structured-clone',
      pagePortEvent: 'detail',
      remoteAudioNeedsElement: false,
      objectUrls: 'background',
      backgroundStopsWhenIdle: false,
      extensionScheme: 'moz-extension',
      // BT.601 at limited range, which Firefox's encoder does not report.
      canvasColour: {
        primaries: 'bt709',
        transfer: 'bt709',
        matrix: 'smpte170m',
        fullRange: false,
      },
      contentScriptsAfterUpdate: 'browser',
      processorTime: 'input-end',
      // IndexedDB's Blobs are files on disk: the file is built from them at no cost in memory.
      storedChunks: 'blobs',
      // Its fingerprinting protection hides WebCodecs from pages: the Options page says so.
      webCodecsHiddenBy: 'resistFingerprinting',
      // It runs an audio graph only where it can open an output device.
      audioOutput: 'device',
      shareSound: false,
      throttlesHiddenTimers: false,
    });
  });

  it('gives Chrome what its service worker, JSON port, worlds and Web Audio need', () => {
    expect(getPlatform('chrome')).toEqual({
      portMessages: 'json',
      pagePortEvent: 'ports',
      remoteAudioNeedsElement: true,
      objectUrls: 'offscreen',
      backgroundStopsWhenIdle: true,
      extensionScheme: 'chrome-extension',
      canvasColour: null,
      // Chrome leaves the tabs open at an update without the new content scripts.
      contentScriptsAfterUpdate: 'background',
      processorTime: 'buffer-after-dispatch',
      // A Blob built over a stored one whose registration Chrome dropped kills the extension.
      storedChunks: 'bytes',
      // No setting of Chrome's hides WebCodecs from a secure page.
      webCodecsHiddenBy: null,
      // A context with a device stands still for a second when its muted tab is unmuted.
      audioOutput: 'none',
      shareSound: true,
      throttlesHiddenTimers: true,
    });
  });

  it('refuses a browser it has no row for', () => {
    expect(() => getPlatform('safari')).toThrow('no platform for the browser "safari"');
  });
});
