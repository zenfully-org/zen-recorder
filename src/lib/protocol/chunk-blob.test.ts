import { chunkBlob } from './chunk-blob';

describe('chunkBlob', () => {
  it('keeps the Blob a chunk came with', () => {
    const blob = new Blob(['abc'], { type: 'video/webm' });

    expect(chunkBlob({ blob })).toBe(blob);
  });

  it('wraps bytes in a Blob of the same bytes', async () => {
    const blob = chunkBlob({ bytes: new Uint8Array([1, 2, 3]) });

    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });
});
