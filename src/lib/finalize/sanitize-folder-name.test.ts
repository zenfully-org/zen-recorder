import { describe, expect, it } from 'vitest';
import { sanitizeFolderName } from './sanitize-folder-name';

describe('sanitizeFolderName', () => {
  // Firefox appends `.download` to a name whose last extension is one of these, folders included,
  // and then refuses the whole path: every recording failed to save.
  it.each([
    ['meetings.local', 'meetings_local'],
    ['shortcut.lnk', 'shortcut_lnk'],
    ['link.url', 'link_url'],
    ['explorer.scf', 'explorer_scf'],
    ['app.desktop', 'app_desktop'],
    ['Calls.LOCAL', 'Calls_LOCAL'],
    ['a.b.url', 'a.b_url'],
  ])('%j becomes %j', (input, expected) => {
    expect(sanitizeFolderName(input)).toBe(expected);
  });

  // Chrome refuses a folder that starts or ends with a tilde ("Invalid filename"), Firefox a path
  // that starts with one ("filename must not be an absolute path"), and a person who writes their
  // home folder's way to a subfolder gets one: every save failed.
  it.each([
    ['~/Recordings', 'Recordings'],
    ['~recordings', 'recordings'],
    ['notes~', 'notes'],
    ['~ ~ calls ~', 'calls'],
    ['~/meetings.local', 'meetings_local'],
  ])('%j becomes %j', (input, expected) => {
    expect(sanitizeFolderName(input)).toBe(expected);
  });

  it.each([
    // Chrome refuses a name whose extension is a class id, which can hide a file's type on Windows.
    ['meetings.{abc}', 'meetings_{abc}'],
    ['meetings.{}', 'meetings_{}'],
    ['a.b.{C0FFEE}', 'a.b_{C0FFEE}'],
  ])('%j becomes %j', (input, expected) => {
    expect(sanitizeFolderName(input)).toBe(expected);
  });

  it('gives no folder for a tilde alone, or one before a device name', () => {
    expect(sanitizeFolderName('~')).toBe('');
    expect(sanitizeFolderName('~/con')).toBe('');
  });

  it.each([
    // Firefox keeps the whitespace in a folder's extension: `. local` is not `.local`.
    'meetings. local',
    'meetings.locale',
    'urls',
    'zen-recorder',
    'notes.webm',
    // A tilde inside a name, and braces that are no extension, are fine in both browsers.
    'my~meetings',
    '{abc}',
    'meetings{abc}',
    'meetings.{abc',
  ])('leaves %j as it is', (input) => {
    expect(sanitizeFolderName(input)).toBe(input);
  });

  it('cleans the rest as any name, and gives no folder for an empty one', () => {
    expect(sanitizeFolderName('my:folder.url')).toBe('my folder_url');
    expect(sanitizeFolderName(' .. ')).toBe('');
  });
});
