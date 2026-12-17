/**
 * A database connection opened on its first use and shared until it ends.
 *
 * The browser can close a connection on its own. Chrome does when a write fails on a full disk
 * ("Encountered disk full while committing transaction"), and from then on every transaction on
 * that connection throws (`InvalidStateError`), even once the disk has room again: a store that
 * kept it could never write again until the extension restarted, and a recording lost everything
 * it recorded after the disk filled. A connection the browser terminated, and an open that failed,
 * are forgotten, so the next use opens a new one.
 */
export interface ReopeningConnection<T> {
  /** The open connection, or a new one when there is none. */
  get(): Promise<T>;
  /** Closes the connection, if one is open; the next `get` opens a new one. */
  close(): Promise<void>;
}

export function createReopeningConnection<T extends { close(): void }>(
  /** Opens a connection; calls `onTerminated` when the browser closes it (never for `close()`). */
  open: (onTerminated: () => void) => Promise<T>,
): ReopeningConnection<T> {
  let current: Promise<T> | null = null;
  const forget = (connection: Promise<T>): void => {
    if (current === connection) current = null;
  };
  return {
    get() {
      if (current) return current;
      const opening = open(() => forget(opening));
      current = opening;
      opening.catch(() => forget(opening));
      return opening;
    },
    async close() {
      const connection = current;
      current = null;
      if (!connection) return;
      (await connection.catch(() => null))?.close();
    },
  };
}
