// @vitest-environment node
/**
 * The manifest keys only one browser reads. Firefox gets its add-on settings and the auto-grant of
 * host permissions for temporary installs; Chrome gets the public key that fixes its extension id
 * (except in the Chrome Web Store's build) and the permission for the offscreen document its
 * service worker makes object URLs in. Each build carries none of the other's keys: Chrome warns
 * about every key it does not know.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getManifestPermissions } from '../../src/lib/project/get-manifest-permissions';
import { getProjectTexts } from '../../src/lib/project/get-project-texts';
import { getProviderCatalog } from '../../src/lib/providers/get-provider-catalog';
import { getGeckoSettings } from '../release/get-gecko-settings';
import { chromeExtensionId, getBrowserManifest } from './get-browser-manifest';

/** What the Chrome Web Store's dashboard is given, with a justification of each permission. */
const chromeListing = (): string =>
  readFileSync(path.resolve(import.meta.dirname, '../../docs/store/chrome-web-store.md'), 'utf8');

describe('getBrowserManifest', () => {
  it('gives Firefox its add-on settings for the channel, and no Chrome key', () => {
    const manifest = getBrowserManifest('firefox', 'self');

    expect(manifest).toEqual({
      description: getProjectTexts().description,
      shortcut: 'Alt+Shift+R',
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

  it('describes the extension to Firefox in the words addons.mozilla.org shows as its summary', () => {
    expect(getBrowserManifest('firefox', undefined).description).toBe(
      getProjectTexts().description,
    );
  });

  // The Chrome Web Store shows the manifest's description as the listing's summary and takes 132
  // characters at most, which Chrome's documentation gives as the description's own limit.
  it.each([
    ['the GitHub release', undefined],
    ['the Chrome Web Store', 'store'],
  ])(
    'describes the extension to Chrome in 132 characters at most, in the build for %s',
    (_, channel) => {
      const { description } = getBrowserManifest('chrome', channel);

      expect(description).toBe(getProjectTexts().shortDescription);
      expect(description.length).toBeLessThanOrEqual(132);
    },
  );

  // The store's reviewers read a justification of each permission and site the manifest asks
  // for, and refuse an item that asks for more than it uses.
  it("justifies each permission of the store's build in docs/store/chrome-web-store.md, and no other", () => {
    const justified = [...chromeListing().matchAll(/^#### `(\w+)`$/gm)].map((match) => match[1]);

    expect(justified.sort()).toEqual(
      [...getManifestPermissions(), ...getBrowserManifest('chrome', 'store').permissions].sort(),
    );
  });

  it("names each site the extension runs on in the store's host permissions justification, and no other", () => {
    const hosts = /^#### Host permissions\n\n```text\n(.*)$/m.exec(chromeListing())?.[1] ?? '';
    const named = [...hosts.matchAll(/https:\/\/[^,:\s]+\/\*/g)].map((match) => match[0]);

    expect(named.sort()).toEqual(
      getProviderCatalog()
        .flatMap((provider) => provider.origins)
        .sort(),
    );
  });

  it('suggests Alt+Shift+R to Firefox as the shortcut that starts or stops a recording', () => {
    expect(getBrowserManifest('firefox', undefined).shortcut).toBe('Alt+Shift+R');
  });

  // Chrome gives an extension no suggested key that is one of its own shortcuts, and says nothing:
  // the command stays without a key. Its own Alt+Shift letters, from Chromium's
  // chrome/browser/ui/accelerator_table.cc (Alt+Shift+R opens Reading mode on Windows and Linux).
  const CHROME_OWN_ALT_SHIFT_LETTERS = ['A', 'B', 'C', 'D', 'I', 'N', 'P', 'R', 'T', 'W', 'X', 'Z'];

  it.each([
    ['the GitHub release', undefined],
    ['the Chrome Web Store', 'store'],
  ])(
    'suggests to Chrome a shortcut Chrome does not keep for itself, in the build for %s',
    (_, channel) => {
      const letter = /^Alt\+Shift\+([A-Z])$/.exec(
        getBrowserManifest('chrome', channel).shortcut,
      )?.[1];

      expect(letter).toBeDefined();
      expect(CHROME_OWN_ALT_SHIFT_LETTERS).not.toContain(letter);
    },
  );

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
