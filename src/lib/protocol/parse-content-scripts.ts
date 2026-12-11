import { z } from 'zod';

/** A content script of the manifest, as `scripting.executeScript` takes it. */
export interface ContentScript {
  matches: string[];
  files: string[];
  world: 'MAIN' | 'ISOLATED';
  allFrames: boolean;
}

/**
 * A script's path from the extension's root: Firefox's copy of the manifest names each script by
 * its full address (`moz-extension://<id>/content-scripts/meet.js`), the manifest by its path.
 */
const toPath = (file: string): string =>
  URL.canParse(file) ? new URL(file).pathname.slice(1) : file;

/** Firefox's copy of the manifest gives a field the manifest leaves out as null. */
const schema = z.array(
  z.object({
    matches: z.array(z.string()),
    js: z
      .array(z.string())
      .nullish()
      .transform((js) => (js ?? []).map(toPath)),
    world: z
      .enum(['MAIN', 'ISOLATED'])
      .nullish()
      .transform((world) => world ?? 'ISOLATED'),
    all_frames: z
      .boolean()
      .nullish()
      .transform((all) => all ?? false),
  }),
);

/**
 * The manifest's `content_scripts` in their order, those with a script only; none when the
 * manifest has none or names something this build does not know. It reads the manifest as
 * `runtime.getManifest()` gives it, in either browser.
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
