// Relative imports only: wxt.config.ts loads this file without the "@" alias.
/**
 * Lets one browser's build take its own version of a module. Beside `<name>.ts`, a twin
 * `<name>.<browser>.ts` (`load-remux.chrome.ts`) exports the same names with the same types; the
 * build for that browser resolves every import of the module to the twin, and every other build
 * never sees the twin. Most differences between the browsers are options a module takes
 * (`getPlatform`); a twin is for the few that decide what gets bundled at all.
 */
import { existsSync } from 'node:fs';
import type { Plugin } from 'vite';

const BROWSERS = ['chrome', 'firefox'];

/** The twin of `id` for `browser`, when one exists; null otherwise. */
export function twinOf(
  id: string,
  browser: string,
  exists: (file: string) => boolean = existsSync,
): string | null {
  const match = /^(.*)\.(tsx?)$/.exec(id);
  if (!match) return null;
  const [, base = '', extension = ''] = match;
  if (BROWSERS.some((name) => base.endsWith(`.${name}`))) return null;
  const twin = `${base}.${browser}.${extension}`;
  return exists(twin) ? twin : null;
}

export function createBrowserTwinsPlugin(browser: string): Plugin {
  return {
    name: 'zen-recorder:browser-twins',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external) return resolved;
      const twin = twinOf(resolved.id, browser);
      return twin ?? resolved;
    },
  };
}
