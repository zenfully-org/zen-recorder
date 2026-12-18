/**
 * Shows a saved recording's file in its folder (the popup's Show file).
 *
 * The file is looked up by its absolute path each time, never by the id `downloads.download` gave
 * it. Firefox numbers the downloads of the extension API anew in every browser session, and a
 * desktop Firefox keeps no finished download in that list across a restart (Gecko's
 * `ext-downloads.js` `DownloadMap`, `DownloadIntegration.shouldPersistDownload`; bug 1247794). A
 * stored id therefore names whatever the next session downloaded under that number, or nothing.
 *
 * When Firefox no longer lists the file (after a restart, or once the person cleared the list),
 * nothing can reveal it: the download folder opens instead, and the error says why and where the
 * file was saved, for the popup to show.
 *
 * The same goes for a file the browser found gone from its path (moved, renamed or deleted; the
 * list's `exists`). Chrome's `downloads.show` does nothing at all for such a download, and says
 * nothing (`DownloadItemImpl::CanShowInFolder`), so Show file did nothing either. A browser looks
 * at the disk again only now and then (Chrome when the list is searched, at most every 10 s), so a
 * file moved a moment ago can still count as there, and the browser gets the call: Firefox and
 * Chrome on Linux open the folder the file was in, Chrome on Windows does nothing
 * (`SHOpenFolderAndSelectItems` needs the file), and Chrome's next search finds the file gone.
 */
import type { Browser } from 'wxt/browser';

/** What showing a file reads of a `downloads.DownloadItem`. */
type ListedDownload = Pick<Browser.downloads.DownloadItem, 'id' | 'filename' | 'exists'>;

export interface ShowSavedFileDeps {
  /** `downloads.search`: Firefox compares `filename` without regard to case. */
  search: (query: { filename: string }) => Promise<ListedDownload[]>;
  /** `downloads.show`: reveals a listed download's file in its folder. */
  show: (downloadId: number) => Promise<unknown>;
  /** `downloads.showDefaultFolder`: opens the download folder. */
  showDefaultFolder: () => void;
}

export async function showSavedFile(filename: string, deps: ShowSavedFileDeps): Promise<void> {
  const listed = await deps.search({ filename });
  // On a case-sensitive disk a path that differs only in case is another file.
  const own = listed.find((item) => item.filename === filename);
  if (own?.exists) {
    await deps.show(own.id);
    return;
  }
  deps.showDefaultFolder();
  const why = own
    ? 'the file is no longer where it was saved (it was moved, renamed or deleted)'
    : 'the browser no longer lists it among its downloads (the list was cleared, or the browser ' +
      'forgot it when it restarted)';
  throw new Error(`${why}, so the download folder opened instead. It was saved as ${filename}`);
}
