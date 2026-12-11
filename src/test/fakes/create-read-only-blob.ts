/**
 * A stored chunk as Chrome can hand it back from IndexedDB: a Blob whose bytes can be read, but
 * which must never be built into another Blob (Chrome kills the extension's process for that once
 * the stored Blob's registration is gone, crbug.com/392376370). Built into a Blob as a part, this
 * double comes out as "[object Object]", so a test sees the mistake in the bytes. Its first
 * `failures` reads fail as Chrome's do (`NotReadableError`).
 */
export function createReadOnlyBlob(text: string, failures = 0): Blob {
  let left = failures;
  const unused = () => {
    throw new Error('a stored chunk is only read');
  };
  const bytes = new TextEncoder().encode(text);
  return {
    size: bytes.byteLength,
    type: '',
    arrayBuffer: async () => {
      if (left > 0) {
        left -= 1;
        throw new DOMException('The requested file could not be read', 'NotReadableError');
      }
      return bytes.slice().buffer;
    },
    bytes: unused,
    slice: unused,
    stream: unused,
    text: unused,
  };
}
