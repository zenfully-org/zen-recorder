/** One of Chrome's processes as the soak reads it. */
export interface ChromeProcess {
  /** Its type in the DevTools protocol's `SystemInfo.getProcessInfo`: `browser`, `renderer`, `GPU`… */
  type: string;
  /** Its command line as `/proc/<pid>/cmdline` holds it. */
  commandLine: string;
  /** Its resident memory, in bytes. */
  rss: number;
}

/**
 * Whether a renderer runs extensions: its command line has `--extension-process`. Its arguments are
 * split by NULs, or by spaces once Chrome rewrote the process's title, as it does for renderers.
 */
const runsExtensions = (process: ChromeProcess): boolean =>
  process.commandLine.split(/[\0 ]/).includes('--extension-process');

/**
 * The soak's three memory figures from Chrome's processes, in bytes. Chrome names no page's
 * process: the meeting page's is the largest renderer that runs no extension (the run's other tabs
 * are blank, and Chrome's spare renderer holds nothing). The extension's are its renderers added up
 * (the service worker and the offscreen document), and the browser's is the `browser` process.
 */
export function pickChromeMemory(processes: readonly ChromeProcess[]): {
  page: number;
  extension: number;
  browser: number;
} {
  const renderers = processes.filter((process) => process.type === 'renderer');
  const pages = renderers.filter((process) => !runsExtensions(process)).map(({ rss }) => rss);
  return {
    page: Math.max(0, ...pages),
    extension: renderers.filter(runsExtensions).reduce((sum, { rss }) => sum + rss, 0),
    browser: processes.find((process) => process.type === 'browser')?.rss ?? 0,
  };
}
