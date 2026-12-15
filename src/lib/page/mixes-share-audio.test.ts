import { describe, expect, it } from 'vitest';
import { mixesShareAudio } from './mixes-share-audio';

describe('mixesShareAudio', () => {
  it.each([
    {
      shared: 'a tab, whose sound is its own',
      surface: 'browser',
      restrict: undefined,
      mixed: true,
    },
    {
      shared: "a screen, whose system sound holds the meeting's",
      surface: 'monitor',
      restrict: undefined,
      mixed: false,
    },
    {
      shared: "a screen whose sound the browser keeps the meeting page's out of",
      surface: 'monitor',
      restrict: true,
      mixed: true,
    },
    {
      shared: "a screen, the page's sound not kept out",
      surface: 'monitor',
      restrict: false,
      mixed: false,
    },
    {
      shared: "a window, whose application's sound can be the browser's",
      surface: 'window',
      restrict: undefined,
      mixed: false,
    },
    { shared: 'a window, the page kept out', surface: 'window', restrict: true, mixed: true },
    {
      shared: 'a share that names no surface',
      surface: undefined,
      restrict: undefined,
      mixed: false,
    },
  ])('$shared: mixed $mixed', ({ surface, restrict, mixed }) => {
    expect(
      mixesShareAudio(surface, restrict === undefined ? {} : { restrictOwnAudio: restrict }),
    ).toBe(mixed);
  });
});
