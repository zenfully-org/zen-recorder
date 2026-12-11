import { z } from 'zod';

/** A content script of the manifest, as `scripting.executeScript` takes it. */
export interface ContentScript {
  matches: string[];
  files: string[];
  world: 'MAIN' | 'ISOLATED';
  allFrames: boolean;
}

const schema = z.array(
  z.object({
    matches: z.array(z.string()),
    js: z.array(z.string()).default([]),
    world: z.enum(['MAIN', 'ISOLATED']).default('ISOLATED'),
    all_frames: z.boolean().default(false),
  }),
);

/**
 * The manifest's `content_scripts` in their order, those with a script only; none when the
 * manifest has none or names something this build does not know.
 */
export function parseContentScripts(input: unknown): ContentScript[] {
  const parsed = schema.safeParse(input ?? []);
  if (!parsed.success) return [];
  return parsed.data
    .filter((entry) => entry.js.length > 0)
    .map((entry) => ({
      matches: entry.matches,
      files: entry.js,
      world: entry.world,
      allFrames: entry.all_frames,
    }));
}
