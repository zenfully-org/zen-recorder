const SUFFIX_RE = /\s*\|\s*Microsoft Teams\s*$/i;
/** The unread count Teams puts in front of its tab title, `(26) ` or `(99+) `. */
const UNREAD_RE = /^\s*\(\d+\+?\)\s*/;
const GENERIC_TITLE = 'Microsoft Teams meeting';

/**
 * The meeting's title from the tab's: without the " | Microsoft Teams" suffix and without the
 * unread count, which changes during the call; never empty.
 */
export function teamsTitleFromDocumentTitle(title: string): string {
  const cleaned = title.replace(UNREAD_RE, '').replace(SUFFIX_RE, '').trim();
  return cleaned === '' || cleaned.toLowerCase() === 'microsoft teams' ? GENERIC_TITLE : cleaned;
}
