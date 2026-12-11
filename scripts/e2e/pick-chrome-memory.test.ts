import { describe, expect, it } from 'vitest';
import { type ChromeProcess, pickChromeMemory } from './pick-chrome-memory';

const MIB = 1024 * 1024;
const ARGS = '/opt/chrome --type=renderer --lang=en-US';
const browserProcess: ChromeProcess = {
  type: 'browser',
  commandLine: '/opt/chrome',
  rss: 300 * MIB,
};
const gpu: ChromeProcess = {
  type: 'GPU',
  commandLine: '/opt/chrome --type=gpu-process',
  rss: 150 * MIB,
};
const meetingPage: ChromeProcess = { type: 'renderer', commandLine: ARGS, rss: 400 * MIB };
const blankTab: ChromeProcess = { type: 'renderer', commandLine: ARGS, rss: 40 * MIB };
// Chrome rewrites a renderer's title, and its arguments then read as one string split by spaces.
const serviceWorker: ChromeProcess = {
  type: 'renderer',
  commandLine: `${ARGS} --extension-process --renderer-client-id=7`,
  rss: 90 * MIB,
};
// A process that kept its arguments has them split by NULs.
const offscreenDocument: ChromeProcess = {
  type: 'renderer',
  commandLine: ['/opt/chrome', '--type=renderer', '--extension-process', ''].join('\0'),
  rss: 60 * MIB,
};
const notAnExtension: ChromeProcess = {
  type: 'renderer',
  commandLine: `${ARGS} --extension-process-limit=2`,
  rss: 10 * MIB,
};

describe('pickChromeMemory', () => {
  it.each([
    {
      name: 'the meeting page is the largest renderer without extensions, wherever it is listed',
      processes: [browserProcess, blankTab, gpu, meetingPage, serviceWorker],
      expected: { page: 400 * MIB, extension: 90 * MIB, browser: 300 * MIB },
    },
    {
      name: "the extension's renderers add up: its service worker and its offscreen document",
      processes: [browserProcess, meetingPage, serviceWorker, offscreenDocument],
      expected: { page: 400 * MIB, extension: 150 * MIB, browser: 300 * MIB },
    },
    {
      name: 'a process that is not a renderer is never the page or the extension',
      processes: [browserProcess, gpu, { ...serviceWorker, type: 'utility' }],
      expected: { page: 0, extension: 0, browser: 300 * MIB },
    },
    {
      name: 'only the switch itself marks an extension process, not a longer one',
      processes: [browserProcess, notAnExtension],
      expected: { page: 10 * MIB, extension: 0, browser: 300 * MIB },
    },
    {
      name: 'a list without the browser process gives it none',
      processes: [meetingPage],
      expected: { page: 400 * MIB, extension: 0, browser: 0 },
    },
  ])('$name', ({ processes, expected }) => {
    expect(pickChromeMemory(processes)).toEqual(expected);
  });
});
