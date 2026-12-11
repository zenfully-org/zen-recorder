import { describe, expect, it, vi } from 'vitest';
import { chunkBlob } from '@/lib/protocol/chunk-blob';
import type { ChunkPayload } from '@/lib/types';
import { createByteBatcher } from './create-byte-batcher';
import type { EncodedChunk } from './create-media-recorder-encoder';

function setup(payload?: ChunkPayload) {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  const chunks: EncodedChunk[] = [];
  /** `stopNext`: the next chunk's consumer is stopped before it takes it. */
  const consumer = { stopNext: false };
  const batcher = createByteBatcher({
    maxBytes: 100,
    maxMs: 3000,
    mimeType: 'video/webm',
    ...(payload ? { payload } : {}),
    setTimeout: (handler, ms) => window.setTimeout(handler, ms),
    clearTimeout: (id) => window.clearTimeout(id),
    now: () => Date.now(),
    onChunk: (c) => {
      if (consumer.stopNext) {
        consumer.stopNext = false;
        throw new Error('stopped short');
      }
      chunks.push(c);
    },
  });
  return { chunks, batcher, consumer };
}

const bytes = (n: number, fill = 1) => new Uint8Array(n).fill(fill);

describe('createByteBatcher', () => {
  it('hands over the batch as one run of bytes when asked for bytes, not a Blob', () => {
    const { chunks, batcher } = setup('bytes');
    batcher.write(new Uint8Array([1, 2]));
    batcher.write(new Uint8Array([3]));
    batcher.flush();

    expect(chunks).toEqual([{ seq: 0, timestampMs: 0, bytes: new Uint8Array([1, 2, 3]) }]);
  });

  it('emits when the size limit is reached, numbering chunks from 0', async () => {
    const { chunks, batcher } = setup();
    batcher.write(bytes(60));
    expect(chunks).toEqual([]);
    expect(batcher.bufferedBytes()).toBe(60);
    batcher.write(bytes(40, 2));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ seq: 0, timestampMs: 0 });
    expect((chunks[0] && chunkBlob(chunks[0]))?.size).toBe(100);
    expect((chunks[0] && chunkBlob(chunks[0]))?.type).toBe('video/webm');
    expect(batcher.bufferedBytes()).toBe(0);
    vi.setSystemTime(15_000);
    batcher.write(bytes(100));
    expect(chunks[1]).toMatchObject({ seq: 1, timestampMs: 5000 });
  });

  it('emits after the time limit when the size limit is not reached', async () => {
    const { chunks, batcher } = setup();
    batcher.write(bytes(10));
    await vi.advanceTimersByTimeAsync(2999);
    batcher.write(bytes(10));
    expect(chunks).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(chunks).toHaveLength(1);
    expect((chunks[0] && chunkBlob(chunks[0]))?.size).toBe(20);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(chunks).toHaveLength(1);
  });

  it('keeps a private copy of the written bytes', async () => {
    const { chunks, batcher } = setup();
    const buffer = bytes(10, 7);
    batcher.write(buffer);
    buffer.fill(0);
    batcher.flush();
    const [chunk] = chunks;
    if (!chunk) throw new Error('nothing was batched');
    expect(new Uint8Array(await chunkBlob(chunk).arrayBuffer())[0]).toBe(7);
  });

  it('flush emits a partial batch and cancels the timer; an empty flush is a no-op', async () => {
    const { chunks, batcher } = setup();
    batcher.flush();
    batcher.write(bytes(5));
    batcher.flush();
    expect(chunks).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(chunks).toHaveLength(1);
  });

  it('ignores empty writes', () => {
    const { chunks, batcher } = setup();
    batcher.write(new Uint8Array(0));
    batcher.flush();
    expect(chunks).toEqual([]);
  });

  it('close flushes once and drops later writes', () => {
    const { chunks, batcher } = setup();
    batcher.write(bytes(5));
    batcher.close();
    batcher.close();
    batcher.write(bytes(5));
    batcher.flush();
    expect(chunks).toHaveLength(1);
  });

  it('hands the same batch again when a flush was stopped before handing it on', () => {
    const { chunks, batcher, consumer } = setup();
    batcher.write(bytes(30));
    // Firefox stops the script of a page whose content process shuts down, wherever it is.
    consumer.stopNext = true;
    expect(() => batcher.flush()).toThrow('stopped short');
    batcher.flush();
    expect(chunks.map((c) => [c.seq, chunkBlob(c).size])).toEqual([[0, 30]]);
    expect(batcher.bufferedBytes()).toBe(0);
  });
});
