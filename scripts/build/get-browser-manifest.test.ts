// @vitest-environment node
/**
 * The manifest keys only one browser reads. Firefox gets its add-on settings and the auto-grant of
 * host permissions for temporary installs; Chrome gets the public key that fixes its extension id,
 * the permission for the offscreen document its service worker makes object URLs in, and the one
 * to put the content scripts into the tabs open at an update, which Chrome leaves without. Each
 * build carries none of the other's keys: Chrome warns about every key it does not know.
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

  it('gives Chrome a key, a minimum version, its two permissions, and no Firefox key', () => {
    const manifest = getBrowserManifest('chrome', undefined);

    expect(manifest.permissions).toEqual(['offscreen', 'scripting']);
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
