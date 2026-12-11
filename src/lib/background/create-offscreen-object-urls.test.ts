/**
 * Chrome's service worker has no `URL.createObjectURL`: an offscreen document makes the object
 * URLs, and the worker reaches it as one of its clients, posting it the Blob itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeMessageChannel, type FakePort } from '@/test/fakes/create-fake-message-channel';
import { createOffscreenObjectUrls } from './create-offscreen-object-urls';

const DOCUMENT_URL = 'chrome-extension://heiachkmlhonlfjfmehiolbmoiiaigfl/offscreen.html';

/** The offscreen document as a client of the worker; `answer` says how it answers a request. */
function createDocument(answer: (data: unknown, reply: FakePort | undefined) => void) {
  const received: unknown[] = [];
  return {
    received,
    client: {
      url: DOCUMENT_URL,
      postMessage(message: unknown, transfer: FakePort[]) {
        received.push(message);
        answer(message, transfer[0]);
      },
    },
  };
}

function setup(
  options: {
    open?: boolean;
    clients?: unknown[];
    answer?: Parameters<typeof createDocument>[0];
  } = {},
) {
  let open = options.open ?? false;
  const created = vi.fn(async () => {
    open = true;
  });
  const document = createDocument(
    options.answer ??
      ((_data, reply) => reply?.postMessage({ url: 'blob:chrome-extension://x/1' })),
  );
  const urls = createOffscreenObjectUrls({
    hasDocument: async () => open,
    createDocument: created,
    matchClients: async () =>
      options.clients ?? [{ url: 'chrome-extension://x/popup.html' }, document.client],
    createChannel: createFakeMessageChannel,
    setTimeout: (handler, ms) => window.setTimeout(handler, ms),
    clearTimeout: (id) => window.clearTimeout(id),
  });
  return { urls, created, document };
}

describe('createOffscreenObjectUrls', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('opens the document once, posts it the Blob and resolves the URL it answers', async () => {
    const { urls, created, document } = setup();
    const blob = new Blob(['video']);

    const both = Promise.all([urls.create(blob), urls.create(blob)]);
    await vi.advanceTimersByTimeAsync(0);
    const [first, second] = await both;

    expect(created).toHaveBeenCalledTimes(1);
    expect(first).toBe('blob:chrome-extension://x/1');
    expect(second).toBe('blob:chrome-extension://x/1');
    expect(document.received).toEqual([
      { type: 'createObjectURL', blob },
      { type: 'createObjectURL', blob },
    ]);
  });

  it('uses the document an earlier worker left open', async () => {
    const { urls, created } = setup({ open: true });

    const made = urls.create(new Blob(['x']));
    await vi.advanceTimersByTimeAsync(0);
    await made;

    expect(created).not.toHaveBeenCalled();
  });

  it('fails when the document is not among the clients', async () => {
    const { urls } = setup({
      clients: [{ url: 'chrome-extension://x/popup.html' }, 'not a client'],
    });

    await expect(urls.create(new Blob(['x']))).rejects.toThrow(
      'the offscreen document is not among the clients',
    );
  });

  it('fails when the document gives no URL within 10 s, ignoring answers that are none', async () => {
    const { urls } = setup({ answer: (_data, reply) => reply?.postMessage({ url: 'https://x' }) });

    const made = urls.create(new Blob(['x']));
    const outcome = expect(made).rejects.toThrow(
      'the offscreen document made no object URL in 10 s',
    );
    await vi.advanceTimersByTimeAsync(10_000);

    await outcome;
  });

  // A URL nobody saves keeps its Blob, a whole recording, alive as long as the document is open.
  it('revokes a URL the document makes after the 10 s, for the save that gave up', async () => {
    let reply: FakePort | undefined;
    const { urls, document } = setup({
      answer: (_data, port) => {
        reply = port;
      },
    });

    const made = urls.create(new Blob(['x']));
    const outcome = expect(made).rejects.toThrow('made no object URL in 10 s');
    await vi.advanceTimersByTimeAsync(10_000);
    await outcome;
    reply?.postMessage({ url: 'blob:chrome-extension://x/late' });
    await vi.advanceTimersByTimeAsync(0);

    expect(document.received.slice(1)).toEqual([
      { type: 'revokeObjectURL', url: 'blob:chrome-extension://x/late' },
    ]);
  });

  it('asks the document to revoke a URL, and shrugs when it is gone', async () => {
    const { urls, document } = setup({ open: true });

    urls.revoke('blob:chrome-extension://x/1');
    await vi.advanceTimersByTimeAsync(0);
    expect(document.received).toEqual([
      { type: 'revokeObjectURL', url: 'blob:chrome-extension://x/1' },
    ]);

    const gone = setup({ open: true, clients: [] });
    gone.urls.revoke('blob:chrome-extension://x/1');
    await vi.advanceTimersByTimeAsync(0);
    expect(gone.document.received).toEqual([]);

    const unreachable = createOffscreenObjectUrls({
      hasDocument: async () => true,
      createDocument: async () => undefined,
      matchClients: () => Promise.reject(new Error('worker stopping')),
      createChannel: createFakeMessageChannel,
      setTimeout: (handler, ms) => window.setTimeout(handler, ms),
      clearTimeout: (id) => window.clearTimeout(id),
    });
    expect(() => unreachable.revoke('blob:chrome-extension://x/1')).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
  });
});
