/**
 * Chrome stops an extension's service worker 30 s after its last event or extension API call,
 * even while a promise of its own still runs: a remux of a long recording takes longer and makes
 * no call. The keep-alive calls the API every 20 s while any work it holds runs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeepAlive } from './create-keep-alive';

function setup() {
  const ping = vi.fn(async () => undefined);
  const keepAlive = createKeepAlive({
    ping,
    setInterval: (handler, ms) => window.setInterval(handler, ms),
    clearInterval: (id) => window.clearInterval(id),
  });
  return { ping, keepAlive };
}

/** Work that ends when the test says. */
function work<T>() {
  let finish: (value: T) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  return { run: () => promise, finish: (value: T) => finish(value), fail: (e: Error) => fail(e) };
}

describe('createKeepAlive', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('calls the API as work starts and every 20 s while it runs, and stops once it ended', async () => {
    const { ping, keepAlive } = setup();
    const remux = work<string>();

    const held = keepAlive.hold(remux.run);
    expect(ping).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(ping).toHaveBeenCalledTimes(4);

    remux.finish('file');
    await expect(held).resolves.toBe('file');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ping).toHaveBeenCalledTimes(4);
  });

  it('keeps one timer for overlapping work, until the last of it ended, even in failure', async () => {
    const { ping, keepAlive } = setup();
    const first = work<number>();
    const second = work<number>();

    const one = keepAlive.hold(first.run);
    const two = keepAlive.hold(second.run);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ping).toHaveBeenCalledTimes(2);

    first.fail(new Error('remux failed'));
    await expect(one).rejects.toThrow('remux failed');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ping).toHaveBeenCalledTimes(3);

    second.finish(2);
    await two;
    await vi.advanceTimersByTimeAsync(40_000);
    expect(ping).toHaveBeenCalledTimes(3);
  });

  it('shrugs off a call that fails: the work goes on', async () => {
    const { ping, keepAlive } = setup();
    ping.mockRejectedValue(new Error('context invalidated'));
    const remux = work<string>();

    const held = keepAlive.hold(remux.run);
    await vi.advanceTimersByTimeAsync(20_000);
    remux.finish('file');

    await expect(held).resolves.toBe('file');
  });
});
