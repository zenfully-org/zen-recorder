/**
 * The offscreen document's side of `createOffscreenObjectUrls` (Chrome): it makes an object URL for
 * each Blob the background posts it, answering on the port the request carries, and revokes one
 * when asked. The URLs live as long as this document does, which the background keeps open.
 */
import { parseOffscreenRequest } from '@/lib/protocol/parse-offscreen-request';

/** What the document needs of a message from the background: its data and its ports. */
export interface OffscreenMessage {
  data: unknown;
  ports: readonly { postMessage(message: unknown): void }[];
}

export interface ServeObjectUrlsDeps {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
}

/** Handles one message from the background; anything it does not know is ignored. */
export function serveObjectUrls(deps: ServeObjectUrlsDeps): (message: OffscreenMessage) => void {
  return (message) => {
    const request = parseOffscreenRequest(message.data);
    if (request?.type === 'revokeObjectURL') deps.revokeObjectURL(request.url);
    const reply = message.ports[0];
    // A URL nobody hears of would never be revoked.
    if (request?.type !== 'createObjectURL' || !reply) return;
    reply.postMessage({ url: deps.createObjectURL(request.blob) });
  };
}
