import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type DownloadProgress,
  type DownloadsDeps,
  saveBlobToDownloads,
} from './save-blob-to-downloads';

const inProgress: DownloadProgress = {
  id: 7,
  state: 'in_progress',
  filename: '/dl/zen-recorder/a.webm',
};
const complete: DownloadProgress = {
  id: 7,
  state: 'complete',
  filename: '/dl/zen-recorder/a.webm',
};

/**
 * The downloads API as the module sees it: `search` answers from the download's state at that
 * moment, one entry of `answers` per call, the last one repeating.
 */
function setup(answers: DownloadProgress[][]) {
  let calls = 0;
  const deps = {
    download: vi.fn(async () => 7),
    search: vi.fn(
      async (_query: { id: number } | { url: string }) =>
        answers[Math.min(calls++, answers.length - 1)] ?? [],
    ),
    createObjectURL: vi.fn(() => 'blob:x'),
    revokeObjectURL: vi.fn(),
    cancel: vi.fn(async (_id: number) => undefined),
    setTimeout: (handler: () => void, ms: number) => setTimeout(handler, ms),
    pollMs: 250,
    timeoutMs: 1000,
  } satisfies DownloadsDeps;
  return { deps };
}

const blob = new Blob(['audio']);

describe('saveBlobToDownloads', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('downloads with uniquify, polls until complete, resolves the final filename and revokes', async () => {
    const { deps } = setup([[inProgress], [inProgress], [complete]]);
    const promise = saveBlobToDownloads(blob, 'zen-recorder/a.webm', deps);
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.download).toHaveBeenCalledWith({
      url: 'blob:x',
      filename: 'zen-recorder/a.webm',
      conflictAction: 'uniquify',
      saveAs: false,
    });
    expect(deps.search).toHaveBeenLastCalledWith({ id: 7 });
    await vi.advanceTimersByTimeAsync(250);
    expect(deps.revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(250);
    await expect(promise).resolves.toEqual({ downloadId: 7, filename: '/dl/zen-recorder/a.webm' });
    expect(deps.search).toHaveBeenCalledTimes(3);
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('waits for an object URL made elsewhere (an offscreen document), and fails when none comes', async () => {
    const { deps } = setup([[complete]]);
    const offscreen = { ...deps, createObjectURL: vi.fn(async () => 'blob:offscreen') };

    await expect(saveBlobToDownloads(blob, 'zen-recorder/a.webm', offscreen)).resolves.toEqual({
      downloadId: 7,
      filename: '/dl/zen-recorder/a.webm',
    });
    expect(offscreen.download).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'blob:offscreen' }),
    );
    expect(offscreen.revokeObjectURL).toHaveBeenCalledWith('blob:offscreen');

    const refused = {
      ...deps,
      createObjectURL: vi.fn(() => Promise.reject(new Error('no offscreen document'))),
    };
    await expect(saveBlobToDownloads(blob, 'zen-recorder/a.webm', refused)).rejects.toThrow(
      'no offscreen document',
    );
  });

  it('notices a download that completes right after the first search answered', async () => {
    // Firefox subscribes an onChanged listener in its parent process asynchronously, so the event
    // of a small file that completes right after `search` answered `in_progress` can reach nobody.
    // No event fires here at all: the next poll has to see it.
    const { deps } = setup([[inProgress], [complete]]);
    const promise = saveBlobToDownloads(blob, 'zen-recorder/a.webm', deps);
    const outcome = expect(promise).resolves;
    await vi.advanceTimersByTimeAsync(250);
    await outcome.toEqual({ downloadId: 7, filename: '/dl/zen-recorder/a.webm' });
  });

  it('returns without waiting when the download is already complete', async () => {
    const { deps } = setup([[{ id: 7, state: 'complete', filename: '/dl/done.webm' }]]);
    await expect(saveBlobToDownloads(blob, 'done.webm', deps)).resolves.toEqual({
      downloadId: 7,
      filename: '/dl/done.webm',
    });
    expect(deps.search).toHaveBeenCalledTimes(1);
  });

  // Given up on, it would still land on disk later, beside the file saved after it.
  it('cancels a download it gives up on, even when the cancel comes too late', async () => {
    const { deps } = setup([[inProgress]]);
    deps.cancel.mockRejectedValueOnce(new Error('Download 7 cannot be canceled'));
    const outcome = expect(saveBlobToDownloads(blob, 'x.md', deps)).rejects.toThrow(
      'download timed out',
    );
    await vi.advanceTimersByTimeAsync(1000);
    await outcome;
    expect(deps.cancel).toHaveBeenCalledWith(7);
  });

  it('rejects and revokes when search fails', async () => {
    const { deps } = setup([[inProgress]]);
    deps.search.mockRejectedValueOnce(new Error('search failed'));
    await expect(saveBlobToDownloads(blob, 'x.webm', deps)).rejects.toThrow('search failed');
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('polls every 250 ms for 10 minutes by default', async () => {
    const { deps } = setup([[inProgress]]);
    const { pollMs: _poll, timeoutMs: _timeout, ...defaults } = deps;
    const promise = saveBlobToDownloads(blob, 'x.webm', defaults);
    const outcome = expect(promise).rejects.toThrow('download timed out');
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await outcome;
    expect(deps.search).toHaveBeenCalledTimes(10 * 60 * 4 + 1);
  });
});

describe('saveBlobToDownloads when the download fails', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // Firefox creates the folders a path names before it creates the download, and hides why that
  // failed (a file where a folder goes, a folder it may not write into) behind its generic words.
  it('says the download folder may be at fault when the browser could not start the download', async () => {
    const { deps } = setup([[complete]]);
    deps.download.mockRejectedValueOnce(new Error('An unexpected error occurred'));
    await expect(saveBlobToDownloads(blob, 'zen-recorder/a.webm', deps)).rejects.toThrow(
      'download failed: the browser could not create the file in the download folder (it said: An unexpected error occurred); check that the folder exists and can be written to, then Retry save',
    );
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  // The finalize saves once more under another name when the browser refuses one: its words stay.
  it("passes on every other refusal of the download in the browser's own words", async () => {
    const { deps } = setup([[complete]]);
    deps.download.mockRejectedValueOnce(new Error('filename must not contain illegal characters'));
    await expect(saveBlobToDownloads(blob, 'zen-recorder/a.webm', deps)).rejects.toThrow(
      /^filename must not contain illegal characters$/,
    );
  });

  it.each([
    {
      name: 'already interrupted, with a reason that names no cause the person can fix',
      answers: [[{ id: 7, state: 'interrupted', filename: '', error: 'NETWORK_FAILED' }]],
      settlesAtMs: 0,
      message: 'download interrupted: NETWORK_FAILED',
    },
    // The download folder or its disk: the person can mend those, and Retry save then saves.
    // Firefox reports every failure of the file as FILE_FAILED; Chrome also the more precise ones.
    {
      name: 'interrupted because the file could not be written',
      answers: [[{ id: 7, state: 'interrupted', filename: '', error: 'FILE_FAILED' }]],
      settlesAtMs: 0,
      message:
        'download failed: the browser could not write the file into the download folder (FILE_FAILED); check that the folder exists and can be written to, then Retry save',
    },
    {
      name: 'interrupted because the browser may not write there',
      answers: [
        [inProgress],
        [{ id: 7, state: 'interrupted', filename: '', error: 'FILE_ACCESS_DENIED' }],
      ],
      settlesAtMs: 250,
      message:
        'download failed: the browser may not write into the download folder (FILE_ACCESS_DENIED); check that the folder exists and can be written to, then Retry save',
    },
    {
      name: 'interrupted on a full disk',
      answers: [
        [inProgress],
        [{ id: 7, state: 'interrupted', filename: '', error: 'FILE_NO_SPACE' }],
      ],
      settlesAtMs: 250,
      message:
        'download failed: the disk is full (FILE_NO_SPACE); free some space, then Retry save',
    },
    {
      name: 'interrupted on a name too long for the disk',
      answers: [[{ id: 7, state: 'interrupted', filename: '', error: 'FILE_NAME_TOO_LONG' }]],
      settlesAtMs: 0,
      message:
        'download failed: the file name is too long for the disk (FILE_NAME_TOO_LONG); shorten the subfolder or the file name in Options, then Retry save',
    },
    {
      name: 'interrupted on a file too large for the disk',
      answers: [
        [inProgress],
        [{ id: 7, state: 'interrupted', filename: '', error: 'FILE_TOO_LARGE' }],
      ],
      settlesAtMs: 250,
      message:
        'download failed: the file is too large for the disk the download folder is on (FILE_TOO_LARGE); choose a download folder on another disk, then Retry save',
    },
    // Chrome blocks every download under its DownloadRestrictions policy, and a supervised
    // profile's under its filter ("blocked due to local policy", Chromium's
    // download_interrupt_reason_values.h); the chunks stay for Retry save once it allows them.
    {
      name: 'blocked by a policy of the browser',
      answers: [[{ id: 7, state: 'interrupted', filename: '', error: 'FILE_BLOCKED' }]],
      settlesAtMs: 0,
      message:
        'download blocked: a policy of this browser forbids downloads (FILE_BLOCKED); ask whoever manages the browser to allow them, then Retry save',
    },
    {
      name: 'interrupted later, without a reason',
      answers: [[inProgress], [{ id: 7, state: 'interrupted', filename: '' }]],
      settlesAtMs: 250,
      message: 'download interrupted: unknown',
    },
    {
      name: 'erased from the download list',
      answers: [[inProgress], []],
      settlesAtMs: 250,
      message: 'download 7 is no longer in the download list',
    },
    {
      name: 'still in progress at the timeout',
      answers: [[inProgress]],
      settlesAtMs: 1000,
      message: 'download timed out',
    },
    // Chrome asks where to save each file when its settings say so, `saveAs: false` or not, and
    // closing its dialog cancels the download.
    {
      name: 'cancelled, by the person',
      answers: [[{ id: 7, state: 'interrupted', filename: '', error: 'USER_CANCELED' }]],
      settlesAtMs: 0,
      message:
        "download cancelled: the browser's Save dialog was closed, or the download was cancelled in its list",
    },
    // A download has no file until the person answers that dialog.
    {
      name: 'still waiting for a file name at the timeout',
      answers: [[{ id: 7, state: 'in_progress', filename: '' }]],
      settlesAtMs: 1000,
      message: "download timed out: the browser's Save dialog was not answered",
    },
  ] satisfies {
    name: string;
    answers: DownloadProgress[][];
    settlesAtMs: number;
    message: string;
  }[])('rejects when $name', async ({ answers, settlesAtMs, message }) => {
    const { deps } = setup(answers);
    let settled = false;
    const promise = saveBlobToDownloads(blob, 'x.webm', deps).finally(() => {
      settled = true;
    });
    const outcome = expect(promise).rejects.toThrow(message);
    if (settlesAtMs > 0) {
      await vi.advanceTimersByTimeAsync(settlesAtMs - 1);
      expect(settled).toBe(false);
    }
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});

/**
 * An earlier attempt at the same file, by a background that stopped before it heard how the
 * download ended: Firefox lists it under its address as download 3 in this browser session.
 */
const earlier = (state: DownloadProgress['state']): DownloadProgress => ({
  id: 3,
  state,
  filename: '/dl/zen-recorder/a.md',
});

describe('saveBlobToDownloads after a background that stopped while it saved', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('takes the file of the earlier download Firefox completed, and downloads nothing', async () => {
    const { deps } = setup([[earlier('complete')]]);
    const saved = saveBlobToDownloads(blob, 'zen-recorder/a.md', {
      ...deps,
      resumeFrom: 'blob:earlier',
    });
    await expect(saved).resolves.toEqual({ downloadId: 3, filename: '/dl/zen-recorder/a.md' });
    expect(deps.search.mock.calls).toEqual([[{ url: 'blob:earlier' }], [{ id: 3 }]]);
    expect(deps.createObjectURL).not.toHaveBeenCalled();
    expect(deps.download).not.toHaveBeenCalled();
  });

  it('waits for the earlier download Firefox is still saving', async () => {
    const { deps } = setup([
      [earlier('in_progress')],
      [earlier('in_progress')],
      [earlier('complete')],
    ]);
    const saved = saveBlobToDownloads(blob, 'zen-recorder/a.md', {
      ...deps,
      resumeFrom: 'blob:earlier',
    });
    const outcome = expect(saved).resolves.toEqual({
      downloadId: 3,
      filename: '/dl/zen-recorder/a.md',
    });
    await vi.advanceTimersByTimeAsync(250);
    await outcome;
    expect(deps.download).not.toHaveBeenCalled();
  });

  // Firefox lists no finished download of an earlier browser session: a copy, never no file.
  it.each([
    { name: 'Firefox no longer lists it', answers: [[], [complete]] },
    {
      name: 'it was interrupted',
      answers: [[earlier('interrupted')], [earlier('interrupted')], [complete]],
    },
    { name: 'it was erased while it ran', answers: [[earlier('in_progress')], [], [complete]] },
  ] satisfies { name: string; answers: DownloadProgress[][] }[])(
    'downloads the file again when $name',
    async ({ answers }) => {
      const { deps } = setup(answers);
      const saved = saveBlobToDownloads(blob, 'zen-recorder/a.webm', {
        ...deps,
        resumeFrom: 'blob:earlier',
      });
      await expect(saved).resolves.toEqual({ downloadId: 7, filename: '/dl/zen-recorder/a.webm' });
      expect(deps.download).toHaveBeenCalledTimes(1);
      expect(deps.search).toHaveBeenLastCalledWith({ id: 7 });
    },
  );

  it("stores the new download's address before the download starts", async () => {
    const { deps } = setup([[complete]]);
    const order: string[] = [];
    deps.download.mockImplementationOnce(async () => {
      order.push('download');
      return 7;
    });
    const remember = vi.fn(async (url: string) => void order.push(`remember ${url}`));
    await saveBlobToDownloads(blob, 'zen-recorder/a.webm', { ...deps, remember });
    expect(order).toEqual(['remember blob:x', 'download']);
  });

  // A file whose download the next attempt could not find again is saved twice.
  it('downloads nothing when the address cannot be stored', async () => {
    const { deps } = setup([[complete]]);
    const remember = vi.fn(async () => {
      throw new Error('QuotaExceededError');
    });
    await expect(
      saveBlobToDownloads(blob, 'zen-recorder/a.webm', { ...deps, remember }),
    ).rejects.toThrow('QuotaExceededError');
    expect(deps.download).not.toHaveBeenCalled();
    expect(deps.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});
