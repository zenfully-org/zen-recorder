/**
 * The file a recording's stored chunks make, in their order. Firefox builds it from the Blobs
 * IndexedDB gives back: files on disk, which cost no memory. Chrome kills the extension's whole
 * process (service worker, offscreen document and every extension page) when a Blob is built
 * over a Blob read back from IndexedDB whose registration it has dropped
 * (crbug.com/392376370, "Bad blob references in BlobRegistry::Register"), so there the file is
 * built from each chunk's bytes, and a chunk whose read fails is read once more from the store.
 */
import { describe, expect, it } from 'vitest';
import { createReadOnlyBlob as readOnlyChunk } from '@/test/fakes/create-read-only-blob';
import { joinChunks } from './join-chunks';

const textOf = async (blob: Blob) => await new Blob([blob]).text();

describe('joinChunks', () => {
  it('builds the file from the stored Blobs where they stay sound (Firefox)', async () => {
    const file = await joinChunks({
      blobs: [new Blob(['a']), new Blob(['b'])],
      readAgain: async () => [],
      type: 'video/webm',
      copy: false,
    });
    expect(file.type).toBe('video/webm');
    expect(await textOf(file)).toBe('ab');
  });

  it('builds the file from the chunks’ bytes, never from the stored Blobs (Chrome)', async () => {
    const file = await joinChunks({
      blobs: [readOnlyChunk('head'), readOnlyChunk('-'), readOnlyChunk('tail')],
      readAgain: async () => [],
      type: 'video/webm',
      copy: true,
    });
    expect(file.type).toBe('video/webm');
    expect(await textOf(file)).toBe('head-tail');
  });

  it('reads the chunks again from the store when a read fails', async () => {
    let reads = 0;
    const file = await joinChunks({
      blobs: [readOnlyChunk('a'), readOnlyChunk('b', 1)],
      readAgain: async () => {
        reads += 1;
        return [readOnlyChunk('a'), readOnlyChunk('b')];
      },
      type: 'audio/webm',
      copy: true,
    });
    expect(reads).toBe(1);
    expect(await textOf(file)).toBe('ab');
  });

  it('gives up with the read’s own error when the chunks read again fail too', async () => {
    await expect(
      joinChunks({
        blobs: [readOnlyChunk('a', 1)],
        readAgain: async () => [readOnlyChunk('a', 1)],
        type: 'audio/webm',
        copy: true,
      }),
    ).rejects.toThrow('The requested file could not be read');
  });
});
