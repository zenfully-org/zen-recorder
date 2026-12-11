/**
 * Chrome's twin of `load-remux.ts`: a service worker may not `import()` a module (the HTML
 * standard forbids it there), so the remux is bundled with the background and loaded at its start.
 */
import { remuxWebm } from '@/lib/finalize/remux-webm';
import type { loadRemux as firefoxLoadRemux } from './load-remux';

export const loadRemux: typeof firefoxLoadRemux = async () => remuxWebm;
