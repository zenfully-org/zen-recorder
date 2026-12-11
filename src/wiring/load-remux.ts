/**
 * The finalize step's remux, loaded when a recording is finalized: Mediabunny is about 590 kB, and
 * an event page that starts often need not parse it each time. Chrome's build takes
 * `load-remux.chrome.ts` instead: its background, a service worker, cannot `import()`.
 */
import type { remuxWebm } from '@/lib/finalize/remux-webm';

export const loadRemux = async (): Promise<typeof remuxWebm> =>
  (await import('@/lib/finalize/remux-webm')).remuxWebm;
