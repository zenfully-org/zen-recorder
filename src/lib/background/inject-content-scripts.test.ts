/**
 * After an install or an update, or once the person grants the extension a site they withheld,
 * Chrome leaves the tabs that were open without the new content scripts (Firefox puts them in
 * itself): a meeting tab kept its recorder but lost its bridge, its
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
  occasion = 'at the install or update',
  connected: number[] = [],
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
      occasion,
      connected,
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

  // Chrome also leaves a tab open while the person withheld the extension's access to its site
  // without the scripts once they grant it.
  it('says in its warnings when it puts them in', async () => {
    const { warnings, run } = setup(
      { [MEET.join(',')]: [4], [ZOOM.join(',')]: [] },
      () => 'gone',
      'once access to the site was granted',
    );
    await run();
    expect(warnings).toEqual([
      'could not put meet-hook.js into tab 4 once access to the site was granted: gone',
      'could not put meet.js into tab 4 once access to the site was granted: gone',
    ]);
  });

  // A site taken away and given back leaves the scripts that ran in its tabs running: a second
  // bridge in such a tab would compete with the first for the tab's connection.
  it('leaves alone a tab whose bridge is connected already', async () => {
    const { injected, warnings, run } = setup(
      { [MEET.join(',')]: [4, 7], [ZOOM.join(',')]: [] },
      () => null,
      'once access to the site was granted',
      [4],
    );
    expect(await run()).toBe(2);
    expect(injected.map((injection) => injection.tabId)).toEqual([7, 7]);
    expect(warnings).toEqual([]);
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
