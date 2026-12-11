import { z } from 'zod';
import type { ChunkMessage } from '@/lib/types';

const header = {
  recordingId: z.uuid(),
  seq: z.number().int().nonnegative(),
  timestampMs: z.number(),
};

/** A chunk holds a Blob, or its bytes (`ChunkData`); a Blob wins when a message names both. */
const schema = z.union([
  z.object({ ...header, blob: z.instanceof(Blob) }),
  z.object({
    ...header,
    bytes: z.custom<Uint8Array<ArrayBuffer>>(
      (value) => value instanceof Uint8Array && value.buffer instanceof ArrayBuffer,
    ),
  }),
]);

export function parseChunkMessage(input: unknown): ChunkMessage | null {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}
