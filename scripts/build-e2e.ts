/**
 * The end-to-end run's build (`pnpm build:e2e`): the production build plus the test probes, with
 * the content scripts also matching the local fixture pages. It sets the variable the build reads
 * and runs WXT's build in this process, so the command works in every shell: cmd and PowerShell,
 * which pnpm uses on Windows, have no `VAR=value command`.
 *
 * Usage: `pnpm build:e2e` (the Firefox build), `E2E_BROWSER=chrome pnpm build:e2e` (Chrome's).
 */
import { build } from 'wxt';
import { e2eBrowser } from './e2e/e2e-browser';

// Read by wxt.config.ts: the content scripts also match the fixture server's pages, and the
// bundles keep the test probes and faults (`import.meta.env.WXT_E2E`, which the config defines).
process.env['ZEN_RECORDER_E2E'] = '1';

async function main(): Promise<void> {
  await build({ browser: e2eBrowser(), manifestVersion: 3 });
}

void main();
