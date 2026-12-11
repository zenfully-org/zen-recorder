/**
 * Object URLs for the downloads API in a background that has no `URL.createObjectURL` (Chrome's
 * service worker). Chrome lets an extension's offscreen document make them (reason `BLOBS`); the
 * worker opens one when it needs it, finds it among its clients and posts it the Blob, a
 * structured clone (a `runtime` message would carry JSON only), with a port for the answer. The
 * downloads API then reads the URL from the worker, the document's origin being the extension's.
 * The document stays open, so its URLs stay valid until revoked.
 */
import { z } from 'zod';

/** A window client of the worker, as `clients.matchAll` lists it. */
interface OffscreenClient<P> {
  url: string;
  postMessage(message: unknown, transfer: P[]): void;
}

/** The worker's end of the channel the answer comes back on. */
interface AnswerPort {
  addEventListener(type: 'message', listener: (event: Event) => void): void;
  start(): void;
  close(): void;
}

export interface OffscreenObjectUrlsDeps<P, T> {
  hasDocument: () => Promise<boolean>;
  /** Opens the document at `OFFSCREEN_PATH` (`offscreen.createDocument`, reason `BLOBS`). */
  createDocument: () => Promise<void>;
  /** The worker's window clients, the offscreen document among them (`clients.matchAll`). */
  matchClients: () => Promise<readonly unknown[]>;
  createChannel: () => { port1: AnswerPort; port2: P };
  setTimeout: (handler: () => void, ms: number) => T;
  clearTimeout: (id: T) => void;
}

export interface ObjectUrls {
  create(blob: Blob): Promise<string>;
  revoke(url: string): void;
}

/** The offscreen document's path in the extension. */
export const OFFSCREEN_PATH = '/offscreen.html';
/** How long the document may take to answer. */
const ANSWER_WITHIN_MS = 10_000;

const answerSchema = z.object({ url: z.string().startsWith('blob:') });

export function createOffscreenObjectUrls<P, T>(deps: OffscreenObjectUrlsDeps<P, T>): ObjectUrls {
  const clientSchema = z.custom<OffscreenClient<P>>(
    (value) =>
      typeof value === 'object' &&
      value !== null &&
      typeof Reflect.get(value, 'url') === 'string' &&
      typeof Reflect.get(value, 'postMessage') === 'function',
  );
  /** The document being opened, so two saves at once open it once. */
  let opening: Promise<void> | null = null;

  const open = async (): Promise<void> => {
    if (await deps.hasDocument()) return;
    opening ??= deps.createDocument().finally(() => {
      opening = null;
    });
    await opening;
  };

  const findDocument = async (): Promise<OffscreenClient<P> | null> => {
    for (const candidate of await deps.matchClients()) {
      const client = clientSchema.safeParse(candidate);
      if (client.success && new URL(client.data.url).pathname === OFFSCREEN_PATH)
        return client.data;
    }
    return null;
  };

  return {
    async create(blob) {
      await open();
      const document = await findDocument();
      if (!document) throw new Error('the offscreen document is not among the clients');
      const channel = deps.createChannel();
      return new Promise<string>((resolve, reject) => {
        let gaveUp = false;
        const timer = deps.setTimeout(() => {
          gaveUp = true;
          reject(
            new Error(`the offscreen document made no object URL in ${ANSWER_WITHIN_MS / 1000} s`),
          );
        }, ANSWER_WITHIN_MS);
        channel.port1.addEventListener('message', (event) => {
          const answer = answerSchema.safeParse(Reflect.get(event, 'data'));
          if (!answer.success) return;
          channel.port1.close();
          const { url } = answer.data;
          // No save uses a URL made after it gave up, and the URL would keep the Blob, a whole
          // recording, alive while the document stays open.
          if (gaveUp) {
            document.postMessage({ type: 'revokeObjectURL', url }, []);
            return;
          }
          deps.clearTimeout(timer);
          resolve(url);
        });
        channel.port1.start();
        document.postMessage({ type: 'createObjectURL', blob }, [channel.port2]);
      });
    },
    revoke(url) {
      findDocument()
        .then((document) => document?.postMessage({ type: 'revokeObjectURL', url }, []))
        .catch(() => undefined);
    },
  };
}
