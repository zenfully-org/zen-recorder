/**
 * After an install or an update, Chrome leaves the tabs that were open without the new content
 * scripts (Firefox puts them in itself): a meeting tab kept its recorder but lost its bridge, its
 * status card and every chunk's way to the extension. The background puts them in, in the
 * manifest's order (a service's MAIN-world hook before its bridge), and one tab or one script
 * that fails stops none of the others.
 */
import { describe, expect, it } from 'vitest';
import type { ContentScript } from '@/lib/protocol/parse-content-scripts';
import { type Injection, injectContentScripts } from './inject-content-scripts';

const MEET = ['https://meet.google.com/*'];
const ZOOM = ['https://*.zoom.us/*'];
const scripts: ContentScript[] = [
  { matches: MEET, files: ['meet-hook.js'], world: 'MAIN', allFrames: false },
  { matches: MEET, files: ['meet.js'], world: 'ISOLATED', allFrames: false },
  { matches: ZOOM, files: ['zoom.js'], world: 'ISOLATED', allFrames: true },
];

function setup(
  tabs: Record<string, number[]>,
  fails: (injection: Injection) => unknown = () => null,
) {
  const injected: Injection[] = [];
  const warnings: string[] = [];
  const run = () =>
    injectContentScripts({
      scripts,
      queryTabs: async (matches) => {
        const found = tabs[matches.join(',')];
        if (!found) throw new Error('tabs.query failed');
        return found;
      },
      execute: async (injection) => {
        const failure = fails(injection);
        if (failure !== null) throw failure;
        injected.push(injection);
      },
      warn: (message) => warnings.push(message),
    });
  return { injected, warnings, run };
}

describe('injectContentScripts', () => {
  it("puts every script into each open tab it matches, in the manifest's order", async () => {
    const { injected, warnings, run } = setup({ [MEET.join(',')]: [4, 7], [ZOOM.join(',')]: [9] });
    expect(await run()).toBe(5);
    expect(injected).toEqual([
      { tabId: 4, files: ['meet-hook.js'], world: 'MAIN', allFrames: false },
      { tabId: 7, files: ['meet-hook.js'], world: 'MAIN', allFrames: false },
      { tabId: 4, files: ['meet.js'], world: 'ISOLATED', allFrames: false },
      { tabId: 7, files: ['meet.js'], world: 'ISOLATED', allFrames: false },
      { tabId: 9, files: ['zoom.js'], world: 'ISOLATED', allFrames: true },
    ]);
    expect(warnings).toEqual([]);
  });

  it('goes on past a tab it cannot reach, and says which', async () => {
    const { injected, warnings, run } = setup(
      { [MEET.join(',')]: [4, 7], [ZOOM.join(',')]: [] },
      (injection) =>
        injection.tabId === 4 ? new Error('Cannot access contents of the page') : null,
    );
    expect(await run()).toBe(2);
    expect(injected.map((injection) => injection.tabId)).toEqual([7, 7]);
    expect(warnings).toEqual([
      'could not put meet-hook.js into tab 4 at the install or update: Cannot access contents of the page',
      'could not put meet.js into tab 4 at the install or update: Cannot access contents of the page',
    ]);
  });

  it('says what a failure that is no Error says', async () => {
    const { warnings, run } = setup({ [MEET.join(',')]: [], [ZOOM.join(',')]: [9] }, () => 'gone');
    expect(await run()).toBe(0);
    expect(warnings).toEqual(['could not put zoom.js into tab 9 at the install or update: gone']);
  });

  it('goes on past a query that fails', async () => {
    const { injected, warnings, run } = setup({ [ZOOM.join(',')]: [9] });
    expect(await run()).toBe(1);
    expect(injected.map((injection) => injection.files)).toEqual([['zoom.js']]);
    expect(warnings).toEqual([
      'could not list the tabs for meet-hook.js at the install or update: tabs.query failed',
      'could not list the tabs for meet.js at the install or update: tabs.query failed',
    ]);
  });
});
