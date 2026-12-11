// @vitest-environment node
/**
 * A module may have a twin for one browser, `<name>.<browser>.ts` beside `<name>.ts`: that
 * browser's build bundles the twin wherever the code imports the module. Chrome's background, a
 * service worker, cannot `import()`, so its twin of the remux loader imports the remux at once.
 */
import { twinOf } from './create-browser-twins-plugin';

const exists = (files: string[]) => (file: string) => files.includes(file);

describe('twinOf', () => {
  it.each([
    {
      name: "the browser's twin of a module that has one",
      id: '/src/wiring/load-remux.ts',
      files: ['/src/wiring/load-remux.chrome.ts'],
      twin: '/src/wiring/load-remux.chrome.ts',
    },
    {
      name: 'nothing for a module without a twin',
      id: '/src/wiring/run-bridge.ts',
      files: ['/src/wiring/load-remux.chrome.ts'],
      twin: null,
    },
    {
      name: "nothing for another browser's twin",
      id: '/src/wiring/load-remux.ts',
      files: ['/src/wiring/load-remux.safari.ts'],
      twin: null,
    },
    {
      name: 'nothing for a file that is not TypeScript source',
      id: '/src/assets/icon.svg',
      files: ['/src/assets/icon.chrome.svg'],
      twin: null,
    },
    {
      name: 'nothing for a twin itself (no twin of a twin)',
      id: '/src/wiring/load-remux.chrome.ts',
      files: ['/src/wiring/load-remux.chrome.chrome.ts'],
      twin: null,
    },
    {
      name: 'nothing for a query-suffixed import',
      id: '/src/wiring/load-remux.ts?raw',
      files: ['/src/wiring/load-remux.chrome.ts'],
      twin: null,
    },
  ])('gives $name', ({ id, files, twin }) => {
    expect(twinOf(id, 'chrome', exists(files))).toBe(twin);
  });
});
