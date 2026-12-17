/**
 * Starts Chrome for Testing for an end-to-end run (`E2E_BROWSER=chrome`), as `launch` starts
 * Firefox: fake camera and microphone allowed without asking, audio that may start without a
 * click (Firefox's run sets the same through prefs), the downloads in the run's folder, and
 * extensions loadable through the DevTools pipe (`browser.installExtension`).
 *
 * The fake microphone plays a steady 1 kHz tone from a WAV file, as Firefox's fake microphone
 * does: Chrome's own beeps once a second, and the scenarios measure the tone to tell a mute.
 * Downloads go to the run's folder through the profile's preferences: Chrome names every
 * download by a GUID when the DevTools protocol sets the folder instead.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import puppeteer, { type Browser } from 'puppeteer';
import { z } from 'zod';
import { handCardOver, handCardsOverInEveryTab } from './hand-card-over-cdp';

export interface ChromeLaunchOptions {
  /** The profile folder to keep (a restart starts again from it); a new one by default. */
  profileDir?: string;
  downloadDir: string;
  /** Where the fake microphone's tone file is kept. */
  e2eDir: string;
  /** Chrome's "Ask where to save each file before downloading" (off by default). */
  askWhereToSave?: boolean;
  /** Headless or not, whatever `E2E_HEADLESS` says. */
  headless?: boolean;
  /**
   * A contrast theme's forced colors, as Windows' give them (`--force-high-contrast`). DevTools'
   * emulated `forced-colors: active` is none: it matches the media query and forces no colour.
   */
  forcedColors?: boolean;
  /** Chrome's default font size in pixels (Settings → Appearance → Font size), 16 by default. */
  fontSize?: number;
}

/** A 1 kHz sine, 10 s long, which Chrome loops: the tone Firefox's fake microphone plays. */
function micToneFile(e2eDir: string): string {
  const file = path.join(e2eDir, 'fake-microphone-1khz.wav');
  if (existsSync(file)) return file;
  mkdirSync(e2eDir, { recursive: true });
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y', '-f', 'lavfi'],
    ...['-i', 'sine=frequency=1000:sample_rate=48000:duration=10'],
    ...['-af', 'volume=0.5', '-ac', '1', file],
  ]);
  return file;
}

const preferencesSchema = z.record(z.string(), z.unknown());

/**
 * Sets the profile's download folder, and its default font size when one is given, keeping
 * whatever else a kept profile holds.
 */
function setDownloadFolder(
  profileDir: string,
  downloadDir: string,
  askWhereToSave: boolean,
  fontSize: number | undefined,
): void {
  const file = path.join(profileDir, 'Default', 'Preferences');
  mkdirSync(path.dirname(file), { recursive: true });
  const existing = existsSync(file)
    ? preferencesSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
    : {};
  const preferences = {
    ...existing,
    download: {
      default_directory: downloadDir,
      prompt_for_download: askWhereToSave,
      directory_upgrade: true,
    },
    savefile: { default_directory: downloadDir },
    ...(fontSize === undefined ? {} : { webkit: { webprefs: { default_font_size: fontSize } } }),
  };
  writeFileSync(file, JSON.stringify(preferences));
}

export async function launchChrome(options: ChromeLaunchOptions): Promise<Browser> {
  const profileDir =
    options.profileDir ?? mkdtempSync(path.join(os.tmpdir(), 'zen-recorder-chrome-'));
  setDownloadFolder(
    profileDir,
    options.downloadDir,
    options.askWhereToSave ?? false,
    options.fontSize,
  );
  const browser = await puppeteer.launch({
    browser: 'chrome',
    executablePath: await chromeExecutable(),
    headless: options.headless ?? process.env['E2E_HEADLESS'] !== '0',
    pipe: true,
    enableExtensions: true,
    userDataDir: profileDir,
    // Chrome as people run it. Puppeteer turns its background throttling off, and a hidden tab
    // then ran as one in front: the run never saw that Chrome wakes a hidden page's timers once a
    // second, unless the page made a sound in the last 30 s (scenario 1's hidden phase). It also
    // keeps Chrome's own extensions from starting, and the run took the first extension worker for
    // the recorder's: with them running, scenario 111 asked to change the site access of one of
    // Chrome's own (`findExtensionWorker`).
    ignoreDefaultArgs: [
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-component-extensions-with-background-pages',
    ],
    args: [
      // Chrome 147, the oldest the extension supports (`E2E_CHROME` may name it), answers
      // `Extensions.loadUnpacked`, which `installExtension` sends, only with this flag: "Method
      // not available" without it. The Chrome for Testing Puppeteer pins needs none and takes it.
      '--enable-unsafe-extension-debugging',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${micToneFile(options.e2eDir)}`,
      '--autoplay-policy=no-user-gesture-required',
      ...(options.forcedColors ? ['--force-high-contrast'] : []),
    ],
  });
  // The fake pages read the status card through the root the test build hands them.
  handCardsOverInEveryTab(browser);
  await Promise.all((await browser.pages()).map((page) => handCardOver(page)));
  // A profile of its own goes with the browser; a kept one stays for the next start. Chrome's
  // processes can still write to it once the connection is gone, and a folder that refills as it
  // is deleted threw ENOTEMPTY from this handler and ended a CI run whose scenarios had passed:
  // the delete tries again, and a profile left in the temporary folder is only said.
  if (!options.profileDir) {
    browser.on('disconnected', () => {
      rm(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(
        (error: unknown) => console.warn(`could not delete Chrome's profile ${profileDir}:`, error),
      );
    });
  }
  return browser;
}

/** The Chrome the run starts: `E2E_CHROME`, else the Chrome for Testing this Puppeteer pins. */
export async function chromeExecutable(): Promise<string> {
  return process.env['E2E_CHROME'] ?? (await puppeteer.executablePath());
}
