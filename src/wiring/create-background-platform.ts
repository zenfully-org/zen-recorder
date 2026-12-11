/**
 * The background's side of the platform (`getPlatform`): where object URLs for downloads come
 * from, whether long work keeps the background alive, and how a tab's Port messages are read.
 * Firefox's event page does all three itself; Chrome's service worker gets an offscreen document,
 * a keep-alive and the decoder of the bytes its JSON-only Port carries.
 */
import { browser } from '#imports';
import { createKeepAlive, type KeepAlive } from '@/lib/background/create-keep-alive';
import {
  createOffscreenObjectUrls,
  type ObjectUrls,
  OFFSCREEN_PATH,
} from '@/lib/background/create-offscreen-object-urls';
import { decodePortMessage } from '@/lib/messaging/decode-port-message';
import type { Platform } from '@/lib/platform/get-platform';

export interface BackgroundPlatform {
  objectUrls: ObjectUrls;
  keepAlive: KeepAlive;
  /** Reads a tab's Port message (`RecordingManagerDeps.decode`), where the Port needs it. */
  decode?: (raw: unknown) => unknown;
}

/** The worker's window clients, the offscreen document among them. */
const matchClients = async (): Promise<readonly unknown[]> => {
  const clients: unknown = Reflect.get(globalThis, 'clients');
  if (typeof clients !== 'object' || clients === null) return [];
  const matchAll: unknown = Reflect.get(clients, 'matchAll');
  if (typeof matchAll !== 'function') return [];
  const found: unknown = await Reflect.apply(matchAll, clients, [
    { includeUncontrolled: true, type: 'window' },
  ]);
  return Array.isArray(found) ? found : [];
};

export function createBackgroundPlatform(platform: Platform): BackgroundPlatform {
  const objectUrls: ObjectUrls =
    platform.objectUrls === 'offscreen'
      ? createOffscreenObjectUrls({
          hasDocument: () => browser.offscreen.hasDocument(),
          createDocument: () =>
            browser.offscreen.createDocument({
              url: OFFSCREEN_PATH.slice(1),
              reasons: [browser.offscreen.Reason.BLOBS],
              justification: 'Object URLs for the recordings and notes the downloads API saves.',
            }),
          matchClients,
          createChannel: () => new MessageChannel(),
          setTimeout: (handler, ms) => setTimeout(handler, ms),
          clearTimeout: (id) => clearTimeout(id),
        })
      : {
          create: async (blob) => URL.createObjectURL(blob),
          revoke: (url) => URL.revokeObjectURL(url),
        };
  const keepAlive: KeepAlive = platform.backgroundStopsWhenIdle
    ? createKeepAlive({
        ping: () => browser.runtime.getPlatformInfo(),
        setInterval: (handler, ms) => setInterval(handler, ms),
        clearInterval: (id) => clearInterval(id),
      })
    : { hold: (work) => work() };
  return {
    objectUrls,
    keepAlive,
    ...(platform.portMessages === 'json' ? { decode: decodePortMessage } : {}),
  };
}
