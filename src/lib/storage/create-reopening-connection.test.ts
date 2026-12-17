import { describe, expect, it } from 'vitest';
import { createReopeningConnection } from './create-reopening-connection';

interface FakeConnection {
  id: number;
  closed: boolean;
  close(): void;
}

/** An `open` that counts its calls, fails while `failing` is set, and keeps each termination. */
function opener() {
  const terminations: (() => void)[] = [];
  const state = { opens: 0, failing: false };
  const open = (onTerminated: () => void): Promise<FakeConnection> => {
    state.opens += 1;
    if (state.failing) return Promise.reject(new Error('Encountered disk full while opening'));
    terminations.push(onTerminated);
    const connection: FakeConnection = {
      id: state.opens,
      closed: false,
      close() {
        connection.closed = true;
      },
    };
    return Promise.resolve(connection);
  };
  return { open, state, terminations };
}

describe('createReopeningConnection', () => {
  it('opens on first use and hands every caller the same connection', async () => {
    const { open, state } = opener();
    const connection = createReopeningConnection(open);
    expect(state.opens).toBe(0);
    const [first, second] = await Promise.all([connection.get(), connection.get()]);
    expect(first).toBe(second);
    expect(await connection.get()).toBe(first);
    expect(state.opens).toBe(1);
  });

  it('opens a new connection once the browser terminated the one it had', async () => {
    const { open, terminations } = opener();
    const connection = createReopeningConnection(open);
    expect((await connection.get()).id).toBe(1);
    terminations[0]?.();
    const second = await connection.get();
    expect(second.id).toBe(2);
    expect(await connection.get()).toBe(second);
  });

  it('keeps the newer connection when an older one is reported terminated again', async () => {
    const { open, terminations } = opener();
    const connection = createReopeningConnection(open);
    await connection.get();
    terminations[0]?.();
    const second = await connection.get();
    terminations[0]?.();
    expect(await connection.get()).toBe(second);
  });

  it('opens again after an open that failed', async () => {
    const { open, state } = opener();
    const connection = createReopeningConnection(open);
    state.failing = true;
    await expect(connection.get()).rejects.toThrow('disk full');
    state.failing = false;
    expect((await connection.get()).id).toBe(2);
  });

  it('closes the open connection, and the next use opens a new one', async () => {
    const { open } = opener();
    const connection = createReopeningConnection(open);
    const first = await connection.get();
    await connection.close();
    expect(first.closed).toBe(true);
    const second = await connection.get();
    expect(second.id).toBe(2);
    expect(second.closed).toBe(false);
  });

  it('closes nothing when it holds no connection or its open failed', async () => {
    const { open, state } = opener();
    const connection = createReopeningConnection(open);
    await connection.close();
    state.failing = true;
    const failed = connection.get();
    await connection.close();
    await expect(failed).rejects.toThrow('disk full');
    state.failing = false;
    expect((await connection.get()).id).toBe(2);
  });
});
