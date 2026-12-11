import type { ChunkData } from '@/lib/types';

/** A chunk's bytes as the Blob the store keeps, whichever way the chunk carried them. */
export function chunkBlob(chunk: ChunkData): Blob {
  return 'blob' in chunk ? chunk.blob : new Blob([chunk.bytes]);
}
