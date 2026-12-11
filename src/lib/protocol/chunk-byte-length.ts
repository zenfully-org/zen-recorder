import type { ChunkData } from '@/lib/types';

/** How many bytes of the recording a chunk holds, whichever way it holds them. */
export function chunkByteLength(chunk: ChunkData): number {
  return 'blob' in chunk ? chunk.blob.size : chunk.bytes.byteLength;
}
