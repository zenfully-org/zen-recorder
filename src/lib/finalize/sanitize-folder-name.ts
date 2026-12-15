/**
 * The downloads subfolder as a name the browsers' downloads APIs accept. On top of what any name
 * needs (`sanitizeFilenameComponent`):
 *
 * - Firefox's sanitizer appends `.download` to a name whose last extension is `.lnk`, `.local`,
 *   `.url`, `.scf` or `.desktop`, in any case and for folders too
 *   (`nsExternalHelperAppService::SanitizeFileName`), and the API then refuses the whole path.
 *   Chrome refuses a folder whose extension is a class id (`.{…}`, `IsShellIntegratedExtension`).
 *   The last dot of such a name becomes `_` (`meetings.local` → `meetings_local`). A folder keeps
 *   the whitespace inside its extension (`. local` is no `.local`), as Firefox does.
 * - Chrome refuses a folder that starts or ends with `~` (`IsSafePortablePathComponent`), and
 *   Firefox takes a path that starts with one for an absolute path, which it refuses too. A home
 *   folder's way to a subfolder gives one (`~/Recordings`, its slash a space): the tildes at the
 *   ends go, and the name is cleaned again (`~/con` is a device name).
 *
 * Every save failed with such a setting. A file name never needs this: it starts with the
 * recording's date and ends in its own extension.
 */
import { sanitizeFilenameComponent } from '@/lib/finalize/sanitize-filename-component';

const REFUSED_EXTENSION_RE = /\.(lnk|local|url|scf|desktop|\{[^.]*\})$/i;
/** What the ends of a folder's name lose: tildes, and the spaces and dots around them. */
const TRIMMED = '~ .';

/** `name` without tildes, spaces and dots at its ends. */
function trimTildes(name: string): string {
  let start = 0;
  let end = name.length;
  while (start < end && TRIMMED.includes(name.charAt(start))) start += 1;
  while (end > start && TRIMMED.includes(name.charAt(end - 1))) end -= 1;
  return name.slice(start, end);
}

export function sanitizeFolderName(input: string): string {
  const cleaned = trimTildes(sanitizeFilenameComponent(input, ''));
  return sanitizeFilenameComponent(cleaned, '').replace(REFUSED_EXTENSION_RE, '_$1');
}
