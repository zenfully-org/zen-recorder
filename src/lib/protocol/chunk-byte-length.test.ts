import { chunkByteLength } from './chunk-byte-length';

describe('chunkByteLength', () => {
  it.each([
    { name: 'a Blob', chunk: { blob: new Blob([new Uint8Array(5)]) } },
    { name: 'bytes', chunk: { bytes: new Uint8Array(5) } },
  ])('counts the bytes of $name', ({ chunk }) => {
    expect(chunkByteLength(chunk)).toBe(5);
  });
});
