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
    });
  });

  it('refuses a browser it has no row for', () => {
    expect(() => getPlatform('safari')).toThrow('no platform for the browser "safari"');
  });
});
