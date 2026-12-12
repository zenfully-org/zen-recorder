import { z } from 'zod';

/** The part of the browser's session storage area (`storage.session`) the claim reads and writes. */
export interface SessionArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const START_KEY = 'zen-recorder:started';

const startMark = z.object({ [START_KEY]: z.literal(true) });

/**
 * Whether this start of the background is the extension's own start rather than a restart of its
 * worker, and marks it, so that the next restart says no. Chrome stops an idle service worker
 * whenever it likes and starts it again for the next event; the session storage area survives
 * that, held in memory for as long as the extension is loaded. Chrome clears it when it unloads
 * the extension (turned off, reloaded, updated or uninstalled: Chromium's
 * `SessionStorageManager::OnExtensionUnloaded`), and a browser that starts again has none.
 */
export async function claimExtensionStart(session: SessionArea): Promise<boolean> {
  if (startMark.safeParse(await session.get(START_KEY)).success) return false;
  await session.set({ [START_KEY]: true });
  return true;
}
