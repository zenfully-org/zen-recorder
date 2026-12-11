import { describe, expect, it } from 'vitest';
import { parseChunkMessage } from './parse-chunk-message';

const valid = {
  recordingId: '4f3c6d2a-9d7c-4a4e-9f1e-0c1b2a3d4e5f',
  seq: 3,
  blob: new Blob(['abc']),
  timestampMs: 9000,
};

const { blob: _blob, ...withoutData } = valid;

describe('parseChunkMessage', () => {
  it('accepts a valid chunk and keeps the Blob instance', () => {
    const parsed = parseChunkMessage(valid);
    expect(parsed && 'blob' in parsed ? parsed.blob : null).toBe(valid.blob);
    expect(parsed?.seq).toBe(3);
  });

  it('accepts a chunk that carries its bytes instead (a page that hands its bridge bytes)', () => {
    const bytes = new Uint8Array([1, 2, 3]);

    const parsed = parseChunkMessage({ ...withoutData, bytes });

    expect(parsed && 'bytes' in parsed ? parsed.bytes : null).toBe(bytes);
  });

  it.each([
    ['a negative seq', { ...valid, seq: -1 }],
    ['a fractional seq', { ...valid, seq: 1.5 }],
    ['a non-Blob payload', { ...valid, blob: 'data' }],
    ['bytes that are not a Uint8Array', { ...withoutData, bytes: [1, 2, 3] }],
    ['no data at all', withoutData],
    ['a bad id', { ...valid, recordingId: 'x' }],
  ])('rejects %s', (_label, input) => {
    expect(parseChunkMessage(input)).toBeNull();
  });
});
