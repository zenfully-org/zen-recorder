/**
 * The downloads subfolder as a name the browsers' downloads APIs accept. On top of what any name
 * needs (`sanitizeFilenameComponent`, which also takes the tildes off its ends, so a home folder's
 * way to a subfolder, `~/Recordings`, is `Recordings`): Firefox's sanitizer appends `.download` to
 * a name whose last extension is `.lnk`, `.local`, `.url`, `.scf` or `.desktop`, in any case and
 * for folders too (`nsExternalHelperAppService::SanitizeFileName`), and the API then refuses the
 * whole path. Chrome refuses a folder whose extension is a class id (`.{…}`,
 * `IsShellIntegratedExtension`). Every save failed with such a folder. The last dot of such a name
 * becomes `_` (`meetings.local` → `meetings_local`). A folder keeps the whitespace inside its
 * extension (`. local` is no `.local`), as Firefox does. A file name never needs this: it ends in
 * the recording's own extension.
 */
import { sanitizeFilenameComponent } from '@/lib/finalize/sanitize-filename-component';

const REFUSED_EXTENSION_RE = /\.(lnk|local|url|scf|desktop|\{[^.]*\})$/i;

export function sanitizeFolderName(input: string): string {
  return sanitizeFilenameComponent(input, '').replace(REFUSED_EXTENSION_RE, '_$1');
}
