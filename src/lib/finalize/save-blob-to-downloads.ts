/**
 * Saves a Blob through the downloads API and resolves once the file is complete on disk. The object
 * URL must be created in an extension page (Firefox rejects content-script blob URLs, bug 1696174)
 * and revoked only after the download ends.
 *
 * Completion is read by polling `downloads.search`, not from `downloads.onChanged`: Firefox
 * subscribes a listener in its parent process asynchronously, so a small file can complete before
 * a listener hears it, and the save then waited for an event that had already fired. `search`
 * answers from the download's live state, so a poll cannot miss the end.
 *
 * A background can stop while it saves (an update, a reload), after Firefox completed the download
 * but before the caller stored the result, and the next background saves the file again: Firefox
 * gives the copy a numbered name, one the next recording may have been meant to use. So a save can
 * `remember` its download's address before the download starts, and a later attempt at the same
 * file passes it back as `resumeFrom`. Firefox lists a download under its address for the whole
 * browser session, extension reloads included (one download list in the parent process for every
 * extension, `ext-downloads.js`), and its blob address names that download alone. A download it
 * still lists as complete is the file: the save takes it and downloads nothing. One still running
 * is waited for. One interrupted, or no longer listed (a desktop Firefox forgets finished
 * downloads when it restarts, and when its history is cleared), is saved again: a copy is better
 * than no file.
 */
import type { Browser } from 'wxt/browser';

export interface SaveResult {
  downloadId: number;
  filename: string;
}

/** What a save reads of a `downloads.DownloadItem`. */
export type DownloadProgress = Pick<
  Browser.downloads.DownloadItem,
  'id' | 'state' | 'filename' | 'error'
>;

export interface DownloadsDeps {
  download: (options: Browser.downloads.DownloadOptions) => Promise<number>;
  /** `downloads.search`: by id, or by address (compared whole, without regard to case). */
  search: (query: { id: number } | { url: string }) => Promise<DownloadProgress[]>;
  /**
   * An object URL for the Blob, made where the downloads API can read it: in an event page at once,
   * from a service worker in an offscreen document, which answers later.
   */
  createObjectURL: (blob: Blob) => string | Promise<string>;
  revokeObjectURL: (url: string) => void;
  /** Cancels a download given up on, so it does not land on disk later. */
  cancel: (downloadId: number) => Promise<void>;
  setTimeout: (handler: () => void, ms: number) => unknown;
  /** How often the download's state is read (default 250 ms). */
  pollMs?: number;
  /** Gives up on a download still in progress after this long (default 10 min). */
  timeoutMs?: number;
  /** The address an earlier attempt at this file remembered, when it never heard how it ended. */
  resumeFrom?: string | undefined;
  /** Stores the address of the download before it starts; the save fails when it cannot. */
  remember?: (url: string) => Promise<void>;
}

/** What the person can do about a download folder the browser could not write into. */
const MEND_FOLDER = 'check that the folder exists and can be written to, then Retry save';

/**
 * Why a download was interrupted, in words for the popup's row, the tab's toast and Diagnostics,
 * for the causes the person can do something about; the browser's own reason stays in brackets.
 *
 * - Chrome asks where to save each file when its download settings say so, even for an extension
 *   that passes `saveAs: false` (Firefox's own setting gives way to it), and closing that dialog
 *   cancels the download; so does Cancel in either browser's download list.
 * - The download folder or its disk. Firefox reports every failure of the file as `FILE_FAILED`
 *   (Gecko's `ext-downloads.js`); Chrome reports the more precise reasons too.
 * - A policy of the browser. Chrome blocks every download under its `DownloadRestrictions` policy
 *   (a managed browser) and a supervised profile's under its filter: "blocked due to local
 *   policy" (Chromium's `download_interrupt_reason_values.h`). Whoever manages the browser can
 *   allow them, and Retry save then saves.
 *
 * Any other reason is passed on as it is.
 */
const INTERRUPTIONS = new Map([
  [
    'USER_CANCELED',
    "download cancelled: the browser's Save dialog was closed, or the download was cancelled in its list",
  ],
  [
    'FILE_FAILED',
    `download failed: the browser could not write the file into the download folder (FILE_FAILED); ${MEND_FOLDER}`,
  ],
  [
    'FILE_ACCESS_DENIED',
    `download failed: the browser may not write into the download folder (FILE_ACCESS_DENIED); ${MEND_FOLDER}`,
  ],
  [
    'FILE_NO_SPACE',
    'download failed: the disk is full (FILE_NO_SPACE); free some space, then Retry save',
  ],
  [
    'FILE_NAME_TOO_LONG',
    'download failed: the file name is too long for the disk (FILE_NAME_TOO_LONG); shorten the subfolder or the file name in Options, then Retry save',
  ],
  [
    'FILE_TOO_LARGE',
    'download failed: the file is too large for the disk the download folder is on (FILE_TOO_LARGE); choose a download folder on another disk, then Retry save',
  ],
  [
    'FILE_BLOCKED',
    'download blocked: a policy of this browser forbids downloads (FILE_BLOCKED); ask whoever manages the browser to allow them, then Retry save',
  ],
]);

/**
 * Firefox creates the folders a path names before it creates the download, and when that fails (a
 * file where a folder goes, a folder it may not write into), the extension gets only the words it
 * gives every error it does not pass on (Gecko's `ExtensionCommon.sys.mjs`).
 */
const UNEXPECTED = 'An unexpected error occurred';
/** A download has no file name until the person answers that dialog. */
const UNANSWERED = "download timed out: the browser's Save dialog was not answered";

/** How long a save waits for a download, and how often it looks. */
interface Timing {
  pollMs: number;
  timeoutMs: number;
}

/**
 * Download `downloadId` once it ended (complete or interrupted), or undefined once Firefox no
 * longer lists it: only an erase removes it, and nothing reports on it again. One still running
 * at the timeout is cancelled, and the save fails.
 */
async function waitForEnd(
  downloadId: number,
  deps: DownloadsDeps,
  timing: Timing,
): Promise<DownloadProgress | undefined> {
  for (let waitedMs = 0; ; waitedMs += timing.pollMs) {
    const [item] = await deps.search({ id: downloadId });
    if (item?.state !== 'in_progress') return item;
    if (waitedMs >= timing.timeoutMs) {
      // One that ended meanwhile cannot be cancelled: it is on disk, and the caller hears it failed.
      await deps.cancel(downloadId).catch(() => undefined);
      throw new Error(item.filename === '' ? UNANSWERED : 'download timed out');
    }
    await new Promise<void>((resolve) => {
      deps.setTimeout(resolve, timing.pollMs);
    });
  }
}

/** The file an earlier attempt's download saved, once Firefox ended it; undefined for none. */
async function earlierFile(
  url: string,
  deps: DownloadsDeps,
  timing: Timing,
): Promise<SaveResult | undefined> {
  const [listed] = await deps.search({ url });
  if (!listed) return undefined;
  const end = await waitForEnd(listed.id, deps, timing);
  return end?.state === 'complete' ? { downloadId: listed.id, filename: end.filename } : undefined;
}

/** Starts the download; a refusal keeps the browser's words, unless they say nothing. */
async function startDownload(
  url: string,
  relativePath: string,
  deps: DownloadsDeps,
): Promise<number> {
  try {
    return await deps.download({
      url,
      filename: relativePath,
      conflictAction: 'uniquify',
      saveAs: false,
    });
  } catch (error) {
    if (!(error instanceof Error) || error.message !== UNEXPECTED) throw error;
    throw new Error(
      `download failed: the browser could not create the file in the download folder (it said: ${UNEXPECTED}); ${MEND_FOLDER}`,
    );
  }
}

export async function saveBlobToDownloads(
  blob: Blob,
  relativePath: string,
  deps: DownloadsDeps,
): Promise<SaveResult> {
  const timing = { pollMs: deps.pollMs ?? 250, timeoutMs: deps.timeoutMs ?? 10 * 60 * 1000 };
  if (deps.resumeFrom !== undefined) {
    const saved = await earlierFile(deps.resumeFrom, deps, timing);
    if (saved) return saved;
  }
  const url = await deps.createObjectURL(blob);
  try {
    await deps.remember?.(url);
    const downloadId = await startDownload(url, relativePath, deps);
    const end = await waitForEnd(downloadId, deps, timing);
    if (!end) throw new Error(`download ${downloadId} is no longer in the download list`);
    if (end.state === 'interrupted') {
      const reason = end.error ?? 'unknown';
      throw new Error(INTERRUPTIONS.get(reason) ?? `download interrupted: ${reason}`);
    }
    return { downloadId, filename: end.filename };
  } finally {
    deps.revokeObjectURL(url);
  }
}
