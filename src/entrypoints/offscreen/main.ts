/**
 * Chrome's offscreen document (`createOffscreenObjectUrls`): it makes the object URLs the
 * background's downloads read, for the Blobs the background posts it as one of its clients.
 */
import '@/wiring/configure-zod';
import { serveObjectUrls } from '@/lib/offscreen/serve-object-urls';

const serve = serveObjectUrls({
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
});
// Setting the handler starts the client's message queue: what the worker posted before is delivered.
navigator.serviceWorker.onmessage = (event) => serve({ data: event.data, ports: event.ports });
