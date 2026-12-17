import { vi } from 'vitest';

/**
 * Records every connection `indexedDB.open` hands out from now on, so a test can close one the way
 * the browser does (`forceCloseDatabase`): a store never shows its connection.
 */
export function captureOpenedDatabases(): IDBDatabase[] {
  const opened: IDBDatabase[] = [];
  const open = indexedDB.open.bind(indexedDB);
  vi.spyOn(indexedDB, 'open').mockImplementation((name, version) => {
    const request = open(name, version);
    request.addEventListener('success', () => opened.push(request.result));
    return request;
  });
  return opened;
}
