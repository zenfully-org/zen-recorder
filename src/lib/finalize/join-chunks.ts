/** Each chunk's bytes in a Blob of their own, joined: no Blob is built over a stored one. */
async function joinBytes(blobs: readonly Blob[], type: string): Promise<Blob> {
  const parts: Blob[] = [];
  for (const blob of blobs) parts.push(new Blob([await blob.arrayBuffer()]));
  return new Blob(parts, { type });
}

/**
 * The file a recording's stored chunks make, in their order. With `copy` (Chrome), it is built
 * from each chunk's bytes, never from the Blobs IndexedDB gave back: Chrome kills the extension's
 * whole process for a Blob built over one of those whose registration it has dropped
 * (crbug.com/392376370), while reading its bytes fails, and then the chunks are read once more
 * from the store (`readAgain`). Without it (Firefox), the stored Blobs are files on disk, and the
 * file is built from them at no cost in memory.
 */
export async function joinChunks(deps: {
  blobs: readonly Blob[];
  readAgain: () => Promise<readonly Blob[]>;
  type: string;
  copy: boolean;
}): Promise<Blob> {
  const { blobs, type } = deps;
  if (!deps.copy) return new Blob([...blobs], { type });
  try {
    return await joinBytes(blobs, type);
  } catch {
    return await joinBytes(await deps.readAgain(), type);
  }
}
