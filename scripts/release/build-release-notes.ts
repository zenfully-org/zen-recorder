const NOTICE_PLACEHOLDERS = ['{version}', '{sha256}'];
const DOWNLOADS_PLACEHOLDERS = ['{xpi}', '{version}'];
const SHA256 = /^[0-9a-f]{64}$/;

/** Throws when `text` misses one of `placeholders` or has one it does not know. */
function checkPlaceholders(text: string, placeholders: string[], what: string): void {
  const missing = placeholders.find((placeholder) => !text.includes(placeholder));
  if (missing !== undefined) throw new Error(`the ${what} names no ${missing}`);
  const unknown = text.match(/\{\w+\}/g)?.find((found) => !placeholders.includes(found));
  if (unknown !== undefined) throw new Error(`the ${what} has an unknown placeholder ${unknown}`);
}

/**
 * The notes of a version's GitHub Release: which file is for which browser (`downloads`,
 * `.github/release-notes-downloads.md`, its `{version}` and `{xpi}` filled in), its changelog
 * section (`changes`, as `scripts/release-notes.sh` prints it) and the install steps (`footer`,
 * `.github/release-notes-footer.md`), a blank line apart. A pre-release, which offers the unsigned
 * XPI until Mozilla signed it, opens with `preRelease.notice` (`.github/pre-release-notice.md`),
 * its `{version}` and `{sha256}` filled in, and its table names the unsigned file. Throws on a
 * notice or a table that would leave a placeholder, or a wrong hash, in the published notes.
 */
export function buildReleaseNotes(input: {
  version: string;
  changes: string;
  downloads: string;
  footer: string;
  preRelease?: { notice: string; sha256: string } | undefined;
}): string {
  const { version, preRelease } = input;
  checkPlaceholders(input.downloads, DOWNLOADS_PLACEHOLDERS, 'download table');
  const xpi = `zen-recorder-${version}${preRelease === undefined ? '' : '-unsigned'}.xpi`;
  const downloads = input.downloads.replaceAll('{xpi}', xpi).replaceAll('{version}', version);
  const parts = [downloads, input.changes, input.footer];
  if (preRelease !== undefined) {
    const { notice, sha256 } = preRelease;
    checkPlaceholders(notice, NOTICE_PLACEHOLDERS, 'pre-release notice');
    if (!SHA256.test(sha256)) throw new Error(`"${sha256}" is not a SHA-256 in hex`);
    parts.unshift(notice.replaceAll('{version}', version).replaceAll('{sha256}', sha256));
  }
  return `${parts.map((part) => part.trimEnd()).join('\n\n')}\n`;
}
