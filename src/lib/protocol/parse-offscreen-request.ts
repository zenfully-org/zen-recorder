import { z } from 'zod';

/**
 * What the background asks its offscreen document (Chrome): an object URL for a Blob, answered on
 * the port the request transfers, or to revoke one it made.
 */
export type OffscreenRequest =
  | { type: 'createObjectURL'; blob: Blob }
  | { type: 'revokeObjectURL'; url: string };

const schema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('createObjectURL'), blob: z.instanceof(Blob) }),
  z.object({ type: z.literal('revokeObjectURL'), url: z.string().startsWith('blob:') }),
]);

export function parseOffscreenRequest(input: unknown): OffscreenRequest | null {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}
