// Relative imports only: wxt.config.ts loads this file without the "@" alias.
import { createHash } from 'node:crypto';
import { type GeckoSettings, getGeckoSettings } from '../release/get-gecko-settings';

/**
 * The public half of the key that fixes the Chrome build's extension id. Chrome takes an unpacked
 * extension's id from its folder's path unless the manifest names a key, so without one every copy
 * unpacked to a new folder would be another extension, with its own settings and recordings. The
 * private half is not needed to load an unpacked build and is not in the repository.
 */
const CHROME_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxQ69eF497MiDUIoKdFtSt5zIRTrfNnW9gtzet7m26vjGX7xnGT9mC5G4Aluc+0QQ4QH0MhwtDAD2k/kQcpesJYivc+JQQL5rJud/T9zq860YboxtOVQEKpd7Q4z0oVVjQmpKeJH4Yv/lQborniuZwSvE1Qs4Jvsupiuk2MzMD3t1HYVB1YThXBlgPzfDnYry4Lj3DiYo42Ifu8ZdfMWWe/k3+gLUP/avVzXeCilPV6WZJoF/4XsN6pTzlAb0+6WHR/XUc0DMDoOp3HA3NY6iAgXvQJrPm4G/9PloCFkc+LiT6zHf7i1CjcYi93Z7OsAQBMdue6hovlRNW2X4awU0lQIDAQAB';

/** The oldest Chrome the build is checked on (native base64 on `Uint8Array`, MAIN-world scripts). */
const MINIMUM_CHROME_VERSION = '147';

export interface BrowserManifest {
  /** API permissions this browser's build asks for on top of the shared ones. */
  permissions: string[];
  /** Manifest keys only this browser reads. */
  fields:
    | { browser_specific_settings: { gecko: GeckoSettings }; granted_host_permissions: true }
    | { key: string; minimum_chrome_version: string };
}

/**
 * The manifest keys of the build for `browser` (WXT's target), with the release channel the
 * Firefox build reads from `ZEN_RECORDER_CHANNEL` (the Chrome build has no update manifest to name).
 * An unknown browser throws: its build would otherwise ship without the keys it needs.
 */
export function getBrowserManifest(browser: string, channel: string | undefined): BrowserManifest {
  if (browser === 'firefox') {
    return {
      permissions: [],
      fields: {
        browser_specific_settings: { gecko: getGeckoSettings(channel) },
        // Auto-grants host permissions for temporary installs (about:debugging, BiDi install).
        granted_host_permissions: true,
      },
    };
  }
  if (browser === 'chrome') {
    // The channel names Firefox's update manifest; Chrome updates an unpacked extension only when
    // its folder changes, so its build ignores it.
    return {
      // The service worker has no URL.createObjectURL; an offscreen document makes the object URLs
      // the downloads API saves files from. Chrome leaves the tabs open at an update without the
      // new content scripts; the background puts them in (`scripting.executeScript`).
      permissions: ['offscreen', 'scripting'],
      fields: { key: CHROME_KEY, minimum_chrome_version: MINIMUM_CHROME_VERSION },
    };
  }
  throw new Error(`no manifest keys for the browser ${JSON.stringify(browser)}`);
}

/** The Chrome build's extension id: the key's SHA-256, its first 32 hex digits written a to p. */
export function chromeExtensionId(): string {
  const digest = createHash('sha256').update(Buffer.from(CHROME_KEY, 'base64')).digest('hex');
  return [...digest.slice(0, 32)]
    .map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)))
    .join('');
}
