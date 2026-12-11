import { readFile } from 'node:fs/promises';
import type { Browser } from 'puppeteer';
import { type ChromeProcess, pickChromeMemory } from './pick-chrome-memory';

const KIB = 1024;

/** A process's resident memory and command line; nothing for one gone meanwhile. */
async function readProcess(pid: number): Promise<Omit<ChromeProcess, 'type'>> {
  try {
    const [status, commandLine] = await Promise.all([
      readFile(`/proc/${pid}/status`, 'utf8'),
      readFile(`/proc/${pid}/cmdline`, 'utf8'),
    ]);
    const rssKib = Number(/^VmRSS:\s+(\d+) kB$/m.exec(status)?.[1] ?? 0);
    return { rss: rssKib * KIB, commandLine };
  } catch {
    return { rss: 0, commandLine: '' };
  }
}

/**
 * The resident memory of the meeting page's process, the extension's and the browser's, in Chrome
 * on Linux (the soak's runners): the DevTools protocol lists Chrome's processes with their pid and
 * type (`SystemInfo.getProcessInfo`), and `/proc` gives each one's memory and command line.
 * `pickChromeMemory` says which is which.
 */
export async function readChromeMemory(
  browser: Browser,
): Promise<ReturnType<typeof pickChromeMemory>> {
  const session = await browser.target().createCDPSession();
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const processes = await Promise.all(
      processInfo.map(async ({ type, id }) => ({ type, ...(await readProcess(id)) })),
    );
    return pickChromeMemory(processes);
  } finally {
    await session.detach();
  }
}
