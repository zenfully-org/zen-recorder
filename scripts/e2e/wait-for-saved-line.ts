/** The background's Diagnostics line for a saved file, which says how many chunks the file joined. */
const SAVED_LINE = / info: saved .* \((\d+) chunks, /;

/**
 * Reads a recording's background Diagnostics lines until they hold its "saved" line, and returns
 * them with the number of chunks that line names. The browser writes the file a moment before the
 * background marks the recording saved, deletes its chunks and logs the line, so a scenario that
 * reads the lines as soon as the file is there can find none.
 */
export async function waitForSavedLine(
  read: () => Promise<string[]>,
  timeoutMs = 10_000,
  pollMs = 100,
): Promise<{ lines: string[]; chunks: string }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const lines = await read();
    const chunks = lines.map((line) => line.match(SAVED_LINE)?.[1]).find(Boolean);
    if (chunks !== undefined) return { lines, chunks };
    if (Date.now() >= deadline) {
      throw new Error(`no "saved" line within ${timeoutMs / 1000} s: ${lines.join(' | ')}`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}
