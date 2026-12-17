/**
 * fake-indexeddb 6 closes a connection the way a browser does on its own (the close event fires,
 * every later transaction throws) through `forceCloseDatabase`, which takes the connection. The
 * package's root types name the database class as its parameter instead, and its `lib/` entry has
 * no types, so this states the function as the package's own code reads it
 * (`build/esm/forceCloseDatabase.js`: `closeConnection(db, true)`).
 */
declare module 'fake-indexeddb/lib/forceCloseDatabase' {
  export default function forceCloseDatabase(db: IDBDatabase): void;
}
