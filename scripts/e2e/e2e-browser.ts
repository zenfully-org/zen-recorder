/**
 * The browser an end-to-end run builds for and drives: `E2E_BROWSER=chrome` runs the scenarios in
 * Chrome for Testing with the Chrome build, anything unset or empty in Firefox with the Firefox
 * build, as every run did before the Chrome build existed.
 */
export type E2eBrowser = 'firefox' | 'chrome';

export function e2eBrowser(env: Record<string, string | undefined> = process.env): E2eBrowser {
  const value = env['E2E_BROWSER'] ?? '';
  if (value === '' || value === 'firefox') return 'firefox';
  if (value === 'chrome') return 'chrome';
  throw new Error(`E2E_BROWSER must be "firefox" or "chrome", not ${JSON.stringify(value)}`);
}
