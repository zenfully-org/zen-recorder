/**
 * The manifest's content scripts, as the background reads them to put them into tabs that were open
 * before an install or an update (Chrome does not). Each entry keeps its order: a service's
 * MAIN-world hook comes before its bridge.
 */
import { describe, expect, it } from 'vitest';
import { parseContentScripts } from './parse-content-scripts';

describe('parseContentScripts', () => {
  it('reads each entry in order, with the defaults the manifest leaves out', () => {
    expect(
      parseContentScripts([
        {
          matches: ['https://meet.google.com/*'],
          js: ['content-scripts/meet-hook.js'],
          world: 'MAIN',
          run_at: 'document_start',
        },
        { matches: ['https://meet.google.com/*'], js: ['content-scripts/meet.js'] },
        {
          matches: ['https://*.zoom.us/*'],
          js: ['content-scripts/zoom.js'],
          all_frames: true,
          world: 'ISOLATED',
        },
      ]),
    ).toEqual([
      {
        matches: ['https://meet.google.com/*'],
        files: ['content-scripts/meet-hook.js'],
        world: 'MAIN',
        allFrames: false,
      },
      {
        matches: ['https://meet.google.com/*'],
        files: ['content-scripts/meet.js'],
        world: 'ISOLATED',
        allFrames: false,
      },
      {
        matches: ['https://*.zoom.us/*'],
        files: ['content-scripts/zoom.js'],
        world: 'ISOLATED',
        allFrames: true,
      },
    ]);
  });

  it('leaves out an entry with no script (styles only) and a manifest without entries', () => {
    expect(parseContentScripts([{ matches: ['https://a.example/*'], css: ['a.css'] }])).toEqual([]);
    expect(parseContentScripts(undefined)).toEqual([]);
  });

  it.each([
    ['not a list', 'content_scripts'],
    ['an entry without matches', [{ js: ['a.js'] }]],
    ['a world it does not know', [{ matches: ['https://a.example/*'], js: ['a.js'], world: 'X' }]],
  ])('reads nothing from %s', (_case, input) => {
    expect(parseContentScripts(input)).toEqual([]);
  });
});
