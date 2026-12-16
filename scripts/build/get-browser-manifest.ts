// Relative imports only: wxt.config.ts loads this file without the "@" alias.
import { createHash } from 'node:crypto';
import { getProjectTexts } from '../../src/lib/project/get-project-texts';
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
  /**
   * The manifest's description: AMO's summary for Firefox, and for Chrome the Chrome Web Store's,
   * which takes 132 characters at most.
   */
  description: string;
  /** The key the manifest suggests for starting or stopping a recording (`toggle-recording`). */
  shortcut: string;
  /** API permissions this browser's build asks for on top of the shared ones. */
  permissions: string[];
  /** Manifest keys only this browser reads. */
  fields:
    | { browser_specific_settings: { gecko: GeckoSettings }; granted_host_permissions: true }
    | { key?: string; minimum_chrome_version: string };
}

/**
 * The Chrome build's manifest keys for a release channel. Unset (or the Firefox build's `self`,
 * which the release sets for a whole rebuild) is the zip of the GitHub Release, with the key.
 * `store` is the Chrome Web Store's build: the store refuses a new item whose manifest has a key
 * and gives the item an id of its own, so it has none. An unknown channel throws: a typo would
 * otherwise send the store a build it refuses.
 */
function chromeFields(channel: string | undefined): {
  key?: string;
  minimum_chrome_version: string;
} {
  if (channel === 'store') return { minimum_chrome_version: MINIMUM_CHROME_VERSION };
  if (channel === undefined || channel === '' || channel === 'self') {
    return { key: CHROME_KEY, minimum_chrome_version: MINIMUM_CHROME_VERSION };
  }
  throw new Error(
    `ZEN_RECORDER_CHANNEL must be "store", "self" or unset for Chrome, not ${JSON.stringify(channel)}`,
  );
}

/**
 * The manifest keys of the build for `browser` (WXT's target), with the release channel read from
 * `ZEN_RECORDER_CHANNEL`: Firefox's names its update manifest, Chrome's whether the build is the
 * Chrome Web Store's. An unknown browser throws: its build would otherwise ship without the keys
 * it needs.
 */
export function getBrowserManifest(browser: string, channel: string | undefined): BrowserManifest {
  if (browser === 'firefox') {
    return {
      description: getProjectTexts().description,
      shortcut: 'Alt+Shift+R',
      permissions: [],
      fields: {
        browser_specific_settings: { gecko: getGeckoSettings(channel) },
        // Auto-grants host permissions for temporary installs (about:debugging, BiDi install).
        granted_host_permissions: true,
      },
    };
  }
  if (browser === 'chrome') {
    return {
      description: getProjectTexts().shortDescription,
      // Alt+Shift+R is Chrome's own Reading mode shortcut on Windows and Linux, and Chrome gives
      // an extension no key of its own: S, for start and stop, is free in every Chrome.
      shortcut: 'Alt+Shift+S',
      // The service worker has no URL.createObjectURL; an offscreen document makes the object URLs
      // the downloads API saves files from.
      permissions: ['offscreen'],
      fields: chromeFields(channel),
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
