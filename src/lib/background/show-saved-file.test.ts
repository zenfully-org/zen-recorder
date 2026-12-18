import { describe, expect, it } from 'vitest';
import { saveBlobToDownloads } from '@/lib/finalize/save-blob-to-downloads';
import { createFakeDownloads, type FakeDownloads } from '@/test/fakes/create-fake-downloads';
import { showSavedFile } from './show-saved-file';

const save = (downloads: FakeDownloads, relativePath: string) =>
  saveBlobToDownloads(new Blob(['webm']), relativePath, { ...downloads.deps, pollMs: 5 });

describe('showSavedFile', () => {
  it('reveals the file in its folder', async () => {
    const downloads = createFakeDownloads();
    const { filename } = await save(downloads, 'zen-recorder/standup.webm');
    await showSavedFile(filename, downloads.showDeps);
    expect(downloads.revealed).toEqual(['/downloads/zen-recorder/standup.webm']);
  });

  it('reveals the file of that exact path, not one whose path differs only in case', async () => {
    // Firefox compares the paths without regard to case; on Linux they are two different files.
    const downloads = createFakeDownloads();
    await save(downloads, 'zen-recorder/standup.webm');
    const { filename } = await save(downloads, 'zen-recorder/Standup.webm');
    await showSavedFile(filename, downloads.showDeps);
    expect(downloads.revealed).toEqual(['/downloads/zen-recorder/Standup.webm']);
  });

  it('opens the download folder and says why when the browser no longer lists the file', async () => {
    const downloads = createFakeDownloads();
    const { filename } = await save(downloads, 'zen-recorder/standup.webm');
    downloads.restart();
    // The next session's first download takes the id the recording was saved under.
    await save(downloads, 'invoice.pdf');
    await expect(showSavedFile(filename, downloads.showDeps)).rejects.toThrow(
      'the browser no longer lists it among its downloads (the list was cleared, or the ' +
        'browser forgot it when it restarted), so the download folder opened instead. It was saved as ' +
        '/downloads/zen-recorder/standup.webm',
    );
    expect(downloads.revealed).toEqual(['/downloads']);
  });

  it('opens the download folder and says why when the browser found the file gone', async () => {
    // Chrome's `downloads.show` does nothing at all, and says nothing, for a download whose file
    // it found moved, renamed or deleted (`CanShowInFolder`); its list says so with `exists`.
    const downloads = createFakeDownloads();
    const { filename } = await save(downloads, 'zen-recorder/standup.webm');
    downloads.moveFile(filename, '/downloads/zen-recorder/standup (renamed).webm');
    downloads.checkFiles();
    await expect(showSavedFile(filename, downloads.showDeps)).rejects.toThrow(
      'the file is no longer where it was saved (it was moved, renamed or deleted), so the ' +
        'download folder opened instead. It was saved as /downloads/zen-recorder/standup.webm',
    );
    expect(downloads.revealed).toEqual(['/downloads']);
  });

  it('leaves a file the browser still counts as there to the browser', async () => {
    // A browser looks at the disk again only now and then, so its list can name a file the person
    // just moved; asked to show it, Chrome and Firefox open the folder it was in.
    const downloads = createFakeDownloads();
    const { filename } = await save(downloads, 'zen-recorder/standup.webm');
    downloads.moveFile(filename, '/downloads/zen-recorder/standup (renamed).webm');
    await showSavedFile(filename, downloads.showDeps);
    expect(downloads.revealed).toEqual(['/downloads/zen-recorder/standup.webm']);
  });
});
