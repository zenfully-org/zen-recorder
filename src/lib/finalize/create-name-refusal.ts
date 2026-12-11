/**
 * Test builds only: makes the browser refuse the next save's file name, as it refuses a name with a
 * character the sanitizer let through, so the e2e run can check that the recording is saved under
 * the fallback name, once.
 */
import type { SaveBlob } from '@/lib/finalize/create-save-queue';

export interface NameRefusal {
  save: SaveBlob;
  /** The next save's name gets a zero-width joiner, which the downloads API refuses (both browsers). */
  refuseNextName(): void;
}

export function createNameRefusal(save: SaveBlob): NameRefusal {
  let refuseNext = false;
  return {
    save(blob, relativePath, options) {
      if (!refuseNext) return save(blob, relativePath, options);
      refuseNext = false;
      return save(
        blob,
        relativePath.replace(/[^/]*$/, (leaf) => `\u200D${leaf}`),
      );
    },
    refuseNextName() {
      refuseNext = true;
    },
  };
}
