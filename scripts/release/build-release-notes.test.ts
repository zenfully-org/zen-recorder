// @vitest-environment node
/**
 * The notes of a GitHub Release. A release is published twice: first as a pre-release with the
 * unsigned XPI as soon as its CI passed, then, once Mozilla signed the XPI, as the release with
 * the signed file. The pre-release's notes open with a notice: the file is not signed yet, which
 * browsers install it and at what cost, and the unsigned file's SHA-256. The release's notes are
 * the same without it. Both say first which file is for which browser, then give the version's
 * changelog section, then the install steps.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildReleaseNotes } from './build-release-notes';

const REPO = path.resolve(import.meta.dirname, '../..');
const NOTICE = readFileSync(path.join(REPO, '.github/pre-release-notice.md'), 'utf8');
const DOWNLOADS = readFileSync(path.join(REPO, '.github/release-notes-downloads.md'), 'utf8');

const CHANGES = '### Added\n\n- A feature.\n';
const FOOTER = '---\n\n### Install\n\nThe install steps.\n';
const FILES = 'Get {xpi} or zen-recorder-{version}-chrome.zip.\n';
const SHA256 = '950ad2409f8d3cc3b7a3367558a114b4813948fd59b24887d077def865256b8d';

const release = { version: '0.5.0', changes: CHANGES, downloads: FILES, footer: FOOTER };

describe('buildReleaseNotes', () => {
  it('writes which file to download, the changes and the install steps for the signed release', () => {
    expect(buildReleaseNotes(release)).toBe(
      'Get zen-recorder-0.5.0.xpi or zen-recorder-0.5.0-chrome.zip.\n\n### Added\n\n- A feature.\n\n---\n\n### Install\n\nThe install steps.\n',
    );
  });

  it('opens the pre-release with the notice, naming the unsigned file and its SHA-256', () => {
    const notes = buildReleaseNotes({ ...release, preRelease: { notice: NOTICE, sha256: SHA256 } });

    const [notice = '', rest = ''] = notes.split('\n\nGet ');
    expect(notice).toContain('**Pre-release: not signed by Mozilla yet.**');
    expect(notice).toContain('`zen-recorder-0.5.0-unsigned.xpi`');
    expect(notice).toContain(`SHA-256 of the unsigned file: \`${SHA256}\``);
    expect(notice).not.toMatch(/\{\w+\}/);
    // The file it offers until Mozilla signs it is the unsigned one.
    expect(`Get ${rest}`).toBe(
      buildReleaseNotes(release).replace(
        'zen-recorder-0.5.0.xpi',
        'zen-recorder-0.5.0-unsigned.xpi',
      ),
    );
  });

  // The release page lists the files by name: say which one each browser family installs.
  it('says which file is for Firefox-based browsers and which for Chromium-based ones', () => {
    const notes = buildReleaseNotes({ ...release, version: '1.2.3', downloads: DOWNLOADS });
    const table = notes.slice(0, notes.indexOf('### Added'));
    expect(table).toMatch(/Firefox-based browsers.*`zen-recorder-1\.2\.3\.xpi`/);
    expect(table).toMatch(/Chromium-based browsers.*`zen-recorder-1\.2\.3-chrome\.zip`/);
    expect(table).toContain('`zen-recorder-1.2.3-sources.zip` is the source code');
    expect(table).not.toMatch(/\{\w+\}/);
  });

  it('tells which browsers refuse the unsigned file, and that the pref it needs is for every add-on', () => {
    const notes = buildReleaseNotes({ ...release, preRelease: { notice: NOTICE, sha256: SHA256 } });

    expect(notes).toContain('**Firefox and Firefox Beta** refuse unsigned add-ons');
    expect(notes).toContain('`xpinstall.signatures.required` to `false`');
    expect(notes).toContain('turns off the signature check for every add-on');
    expect(notes).toContain('set the pref back to `true`');
  });

  it('keeps the notes as they are, whatever blank lines the parts end with', () => {
    expect(
      buildReleaseNotes({
        version: '1.0.0',
        changes: `${CHANGES}\n\n`,
        downloads: `${FILES}\n`,
        footer: `${FOOTER}\n`,
        preRelease: { notice: 'Notice for {version}: {sha256}\n\n', sha256: SHA256 },
      }),
    ).toBe(
      `Notice for 1.0.0: ${SHA256}\n\nGet zen-recorder-1.0.0-unsigned.xpi or zen-recorder-1.0.0-chrome.zip.\n\n${CHANGES}\n${FOOTER}`,
    );
  });

  it.each([
    { name: 'no {version}', notice: 'Unsigned: {sha256}', problem: 'names no {version}' },
    { name: 'no {sha256}', notice: 'Version {version}', problem: 'names no {sha256}' },
    {
      name: 'a placeholder it does not know',
      notice: '{version} {sha256} {date}',
      problem: 'has an unknown placeholder {date}',
    },
  ])(
    'refuses a notice with $name, so the pre-release never shows a hole',
    ({ notice, problem }) => {
      expect(() =>
        buildReleaseNotes({ ...release, preRelease: { notice, sha256: SHA256 } }),
      ).toThrow(`the pre-release notice ${problem}`);
    },
  );

  it.each([
    { name: 'no {xpi}', downloads: 'zen-recorder-{version}-chrome.zip', problem: 'names no {xpi}' },
    { name: 'no {version}', downloads: 'Get {xpi}.', problem: 'names no {version}' },
    {
      name: 'a placeholder it does not know',
      downloads: '{xpi} {version} {sha256}',
      problem: 'has an unknown placeholder {sha256}',
    },
  ])(
    'refuses a download table with $name, so the release never shows a hole',
    ({ downloads, problem }) => {
      expect(() => buildReleaseNotes({ ...release, downloads })).toThrow(
        `the download table ${problem}`,
      );
    },
  );

  it('refuses a SHA-256 that is not one, since people compare the file against it', () => {
    expect(() =>
      buildReleaseNotes({ ...release, preRelease: { notice: NOTICE, sha256: 'abc' } }),
    ).toThrow('"abc" is not a SHA-256 in hex');
  });
});
