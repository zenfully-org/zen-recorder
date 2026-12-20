/** The tab's title at `/<code>`: `<meeting> - Google Meet`. */
const TITLE_SUFFIX_RE = /\s*[-–—]\s*Google Meet\s*$/i;
/**
 * The tab's title without that suffix, each form a prefix before the meeting's name:
 * `Meet: <meeting>` at `/meet/<code>` (seen 2026-10), and `Meet - <meeting>` in Chrome since at
 * least 2026-12, at `/<code>` and at `/meet/<code>` alike.
 */
const TITLE_PREFIX_RES = [/^\s*Meet:/, /^\s*Meet\s+[-–—]\s/];

function withoutPrefix(title: string): string {
  const prefix = TITLE_PREFIX_RES.find((form) => form.test(title));
  return prefix ? title.replace(prefix, '') : title;
}

/**
 * The meeting's name from the tab's title, without Meet's suffix or, when there is none, its
 * prefix (a meeting named `Meet: …` or `Meet - …` keeps the name under the suffix); falls back to
 * the meeting code for empty/generic titles.
 */
export function meetingTitleFromDocumentTitle(title: string, meetingCode: string | null): string {
  const name = TITLE_SUFFIX_RE.test(title)
    ? title.replace(TITLE_SUFFIX_RE, '')
    : withoutPrefix(title);
  const cleaned = name.trim();
  if (cleaned.length === 0 || cleaned.toLowerCase() === 'meet') return meetingCode ?? 'meeting';
  return cleaned;
}
