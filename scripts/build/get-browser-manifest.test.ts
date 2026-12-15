// @vitest-environment node
/**
 * The manifest keys only one browser reads. Firefox gets its add-on settings and the auto-grant of
 * host permissions for temporary installs; Chrome gets the public key that fixes its extension id
 * (except in the Chrome Web Store's build) and the permission for the offscreen document its
 * service worker makes object URLs in. Each build carries none of the other's keys: Chrome warns
 * about every key it does not know.
 */
import { createHash } from 'node:crypto';
import { getGeckoSettings } from '../release/get-gecko-settings';
import { chromeExtensionId, getBrowserManifest } from './get-browser-manifest';

describe('getBrowserManifest', () => {
  it('gives Firefox its add-on settings for the channel, and no Chrome key', () => {
    const manifest = getBrowserManifest('firefox', 'self');

    expect(manifest).toEqual({
      permissions: [],
      fields: {
        browser_specific_settings: { gecko: getGeckoSettings('self') },
        granted_host_permissions: true,
      },
    });
  });

  it('gives Chrome a key, a minimum version, its permission, and no Firefox key', () => {
    const manifest = getBrowserManifest('chrome', undefined);

    expect(manifest.permissions).toEqual(['offscreen']);
    expect(Object.keys(manifest.fields).sort()).toEqual(['key', 'minimum_chrome_version']);
  });

  it('refuses a browser it has no keys for, rather than build a manifest that misses them', () => {
    expect(() => getBrowserManifest('safari', undefined)).toThrow(
      'no manifest keys for the browser "safari"',
    );
  });

  // `pnpm install` runs `wxt prepare`, whose browser is Chrome, in the release's environment: the
  // unlisted release sets the channel for the whole rebuild from the sources zip.
  it('ignores the release channel on Chrome: only the Firefox build names an update manifest', () => {
    expect(getBrowserManifest('chrome', 'self')).toEqual(getBrowserManifest('chrome', undefined));
    expect(getBrowserManifest('chrome', '')).toEqual(getBrowserManifest('chrome', undefined));
  });

  // The Chrome Web Store refuses a new item whose manifest has a key ("key field is not allowed in
  // manifest") and gives it an id of its own: its build is the same with no key.
  it('gives the Chrome Web Store build no key, and everything else the same', () => {
    const github = getBrowserManifest('chrome', undefined);
    const store = getBrowserManifest('chrome', 'store');

    expect(store.permissions).toEqual(github.permissions);
    expect(store.fields).toEqual({ minimum_chrome_version: '147' });
  });

  it('refuses a Chrome channel it does not know, rather than send the store a build with a key', () => {
    expect(() => getBrowserManifest('chrome', 'stor')).toThrow(
      'ZEN_RECORDER_CHANNEL must be "store", "self" or unset for Chrome, not "stor"',
    );
  });
});

describe('chromeExtensionId', () => {
  it('is the id Chrome derives from the key: its SHA-256, hex digits written a to p', () => {
    const { fields } = getBrowserManifest('chrome', undefined);
    const key = 'key' in fields ? fields.key : '';
    const digest = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex');

    expect(chromeExtensionId()).toBe(
      [...digest.slice(0, 32)]
        .map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)))
        .join(''),
    );
    expect(chromeExtensionId()).toBe('heiachkmlhonlfjfmehiolbmoiiaigfl');
  });
});
