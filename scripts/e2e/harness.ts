/**
 * Shared plumbing for the end-to-end run: paths, the browser launch, the fixture-page contract and
 * helpers to wait for things and to inspect the saved files. Imported by `scripts/e2e-fixture.ts`
 * and the scenario files (`scripts/e2e/scenario-<name>.ts`); not runnable on its own.
 *
 * THE FIXTURE CONTRACT. Every provider has a fake page under `src/test/fixtures/fake-<id>.html`
 * that mimics the real service's DOM and media plumbing closely enough for its provider code to
 * work unchanged, and exposes the same driver API, so one set of scenarios runs against all of
 * them:
 *   - a `#start` button that joins the call (a real click gives the page user activation),
 *   - `window.__fixture` implementing `FixtureApi` below,
 *   - in a call: the user's own tile plus one remote participant (a 440 Hz tone + moving video),
 *     and `toggleShare()` adds/removes a screen-share tile; the microphone is Firefox's fake one
 *     (a 1 kHz tone), so the two can be told apart in a saved file (`toneLevel`),
 *   - people who join and leave (`addParticipant`, `removeParticipant`) and shares by any of them
 *     (`startShare`, `stopShare`), with the page's own count and markers following, and the
 *     user's own share from the `#share-screen` button (`shareScreen`),
 *   - optionally the host's side, opened at `FixtureTarget.hostMeetingPath`: `#start` joins the
 *     host alone, `knock()` puts a guest in the waiting room and `letIn()` admits them.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny';
import puppeteer, { type Browser, type Frame, type Page } from 'puppeteer';
import { z } from 'zod';
import { holdBrowserLock } from '../browser-lock/hold-browser-lock';
import { describeCardWait } from './describe-card-wait';
import { describeMissingButton } from './describe-missing-button';
import { e2eBrowser } from './e2e-browser';
import { firefoxForPlatform } from './firefox-for-platform';
import { isLostDocument } from './is-lost-document';
import type { VideoStatsSample } from './judge-frame-span';
import { launchChrome } from './launch-chrome';
import { type CardClick, pressWhenShown } from './press-when-shown';
import { type DrawnBadge, readDrawnBadge } from './read-drawn-badge';

export const ROOT = path.resolve(import.meta.dirname, '../..');
/** The browser the run drives (`E2E_BROWSER`): Firefox unless it says Chrome. */
export const E2E_BROWSER = e2eBrowser();
/**
 * The name the browser gives a download whose name is taken, the `n`th time: Firefox writes
 * `X(1).webm`, Chrome `X (1).webm`.
 */
export const numberedName = (name: string, n: number): string =>
  name.replace(/(\.[^.]*)?$/, (extension) =>
    E2E_BROWSER === 'chrome' ? ` (${n})${extension}` : `(${n})${extension}`,
  );
/** The built extension; `E2E_EXTENSION_DIR` points at another build (A/B benchmarks). */
export const EXTENSION_DIR =
  process.env['E2E_EXTENSION_DIR'] ?? path.join(ROOT, `.output/${E2E_BROWSER}-mv3`);
/** The browser: `E2E_FIREFOX`, else the one `pnpm setup:firefox` put under `.tools/`. */
export const FIREFOX =
  process.env['E2E_FIREFOX'] ??
  path.join(ROOT, '.tools', firefoxForPlatform(process.platform, process.arch).executable);
/** What a run leaves: the saved files, and the Diagnostics log of a service whose run failed. */
export const E2E_DIR = path.join(ROOT, '.e2e');
export const DOWNLOAD_DIR = path.join(E2E_DIR, 'downloads');
// Not 4173: that is the port of `pnpm fixture`, which may be serving a browser driven by hand.
export const PORT = Number(process.env['E2E_FIXTURE_PORT'] ?? 4175);

const builtManifestSchema = z.object({
  version: z.string(),
  description: z.string(),
  // Firefox's build only; Chrome's names its id through its key.
  browser_specific_settings: z.object({ gecko: z.object({ id: z.string() }) }).optional(),
  commands: z.record(
    z.string(),
    z.object({ suggested_key: z.object({ default: z.string() }).optional() }),
  ),
});

/** What the run needs from the built extension's manifest. */
export function builtManifest(): z.infer<typeof builtManifestSchema> {
  const file = path.join(EXTENSION_DIR, 'manifest.json');
  return builtManifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** A rect on the page, in CSS pixels of the viewport. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FixtureApi {
  /** Joins the call (same as clicking `#start`). */
  start(): Promise<void>;
  /** Renames the meeting wherever the provider reads its title (tab title, topic). */
  setTitle(title: string): void;
  /** Ends the call the way the service does when the user hangs up (media stops, UI leaves). */
  hangup(): void;
  mute(): void;
  unmute(): void;
  /** Starts/stops a remote screen share. */
  toggleShare(): void;
  /** The people in the call by display name: the user, and everyone else in the order shown. */
  participants(): { self: string; others: string[] };
  /** Someone joins, with their camera on unless `camera` is false; the page's count follows. */
  addParticipant(person: { name: string; camera?: boolean }): void;
  /** Someone leaves (their share too); the page's count follows. */
  removeParticipant(name: string): void;
  /** `by`, one of the others, shares a screen (in place of any share before). */
  startShare(by: string): void;
  stopShare(): void;
  /**
   * The user shares a screen: the page calls `getDisplayMedia`, which Firefox allows only from a
   * click, so a page script's call is refused; a click on the page's `#share-screen` button makes
   * it. Resolves once the share runs. `stopScreenShare` stops it, `sharingScreen` says whether one
   * runs.
   */
  shareScreen(): Promise<void>;
  stopScreenShare(): void;
  sharingScreen(): boolean;
  /**
   * Meet only, whose provider counts the people in the call from the page: the next join (call it
   * before `#start`) connects the remote side's audio and video, as Meet's audio slots are
   * connected before anyone joins, but nobody else is in the call and nothing is sent. Other fake
   * pages leave it out.
   */
  emptySlots?(): void;
  /** Number of video tiles currently showing. */
  tileCount(): number;
  /**
   * Pages whose tiles a worker paints (Zoom): keeps that worker busy for `busyMs` every `everyMs`,
   * for `forMs`, as a client is right after joining. Other fake pages leave it out.
   */
  stallPainter?(busyMs: number, everyMs: number, forMs: number): void;
  /** Runs a background diagnostic through the extension's debug bridge (e2e builds only). */
  probe(name: string): Promise<unknown>;
  /**
   * The status card's shadow root, which is closed to the page: a test build hands it over as
   * `window.__zenRecorderCard`. Null until the card is mounted.
   */
  cardRoot(): ShadowRoot | null;
  /** The recorder's status card, read from its shadow root; null until it is mounted. */
  overlayState(): { state?: string; visible?: string; text?: string } | null;
  /** Clicks a button of the status card by its label ('Record', 'Stop', …), open or not. */
  clickOverlay(name: string): boolean;
}

declare global {
  interface Window {
    __fixture: FixtureApi;
    /** The MediaRecorders the page started, once `trackMediaRecorders` ran. */
    __e2eRecorders?: MediaRecorder[];
    /** Set by `dropPortOnNextEnd` once the held end notice was posted with the Port down. */
    __e2eEndReleased?: boolean;
    /** How many end notices the page posted since `dropPortOnNextEnd` ran. */
    __e2eEndNotices?: number;
    /** Every toast the recorder's overlay showed since `watchToasts` ran. */
    __e2eToasts?: { kind: string; text: string }[];
    __zenRecorderPage?: {
      snapshot(): {
        state: string;
        recordingId: string | null;
        recordingStartedAt: number | null;
        provider: string;
        micLabel: string | null;
        /** Tiles the recorder draws, while a recording with video runs. */
        videoTiles?: number;
      };
      debug(): unknown;
      /** How many bytes of unacked chunks the recordings started from now on may hold. */
      setBacklogLimit?(bytes: number): { backlogLimitBytes: number };
    };
  }
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Polls `fn` until it gives a value; on a timeout, `explain` may say what is missing. */
export async function waitFor<T>(
  label: string,
  fn: () => Promise<T | null | undefined | false>,
  timeoutMs: number,
  explain?: () => Promise<string>,
): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await fn();
    if (value) return value;
    await sleep(250);
  }
  throw new Error(`timeout waiting for ${label}${explain ? `: ${await explain()}` : ''}`);
}

export function expectEqual(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

/**
 * A page, or a frame of one where the service shows its meeting in a frame (Zoom Events): the
 * helpers that only evaluate in the meeting's document take either.
 */
export type MeetingDocument = Page | Frame;

export async function overlayState(page: MeetingDocument): Promise<string | undefined> {
  return page.evaluate(() => window.__fixture?.overlayState()?.state);
}

/**
 * Clicks the status card's button labelled `name`, whether the card is open or not; without one,
 * says what the card showed in the same task, so the reason names the card the click missed.
 */
async function clickCardButton(page: Page, name: string): Promise<CardClick> {
  const missed = await page.evaluate((label) => {
    if (window.__fixture.clickOverlay(label)) return null;
    const root = window.__fixture.cardRoot();
    if (!root) return { mounted: false, state: undefined, buttons: [] };
    const buttons = [...root.querySelectorAll<HTMLElement>('.zr-btn')]
      .filter((button) => !button.hidden)
      .map((button) => button.textContent ?? '');
    const state = root.querySelector<HTMLElement>('.zr-card')?.dataset['state'];
    return { mounted: true, state, buttons };
  }, name);
  if (missed === null) return { clicked: true };
  const { mounted, state, buttons } = missed;
  return { clicked: false, card: mounted ? { state, buttons } : null };
}

/**
 * Clicks the status card's button labelled `name` (Record, Stop, Pause, Resume), whether the card
 * is open or not, and fails at once when the card shows no such button, saying what it shows.
 */
export async function pressCardButton(page: Page, name: string): Promise<void> {
  const result = await clickCardButton(page, name);
  if (!result.clicked) throw new Error(describeMissingButton(name, result.card));
}

/**
 * Clicks the status card's button labelled `name` once the card shows it, for a button that comes
 * with a change the scenario just caused or saw in the page (Pause once `recordingStarted`, Resume
 * once Pause was pressed): the card hears of the page's state a message later than the page has
 * it. Fails after 10 s, saying what the card shows.
 */
export async function pressCardButtonWhenShown(page: Page, name: string): Promise<void> {
  await pressWhenShown(name, () => clickCardButton(page, name));
}

/** True once the encoder actually started (the card says Recording while the probe still runs). */
export async function recordingStarted(page: Page): Promise<boolean> {
  return page.evaluate(() => window.__zenRecorderPage?.snapshot().recordingId != null);
}

/** How long a probe waits for a page's fixture API: a page between two documents has none. */
const FIXTURE_WAIT_MS = 10_000;

/**
 * Runs a background diagnostic through the page's fixture API (e2e builds only). A page can be
 * between two documents when a probe lands: the fake Zoom page navigates a second after a call
 * ends, as the real client does, and has no `window.__fixture` until its script runs again. So a
 * probe waits for the fixture, and asks the next document once more when a navigation took the
 * page away while it ran. A page that never gets the fixture fails with its address.
 */
export async function probe(page: MeetingDocument, name: string): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    await page
      .waitForFunction(() => typeof window.__fixture?.probe === 'function', {
        timeout: FIXTURE_WAIT_MS,
      })
      .catch(() => {
        throw new Error(
          `probe ${name}: ${page.url()} has no fixture API (window.__fixture) after ${FIXTURE_WAIT_MS / 1000} s`,
        );
      });
    try {
      return await page.evaluate((n) => window.__fixture.probe(n), name);
    } catch (error) {
      if (attempt > 1 || !isLostDocument(error)) throw error;
    }
  }
}

const toolbarBadgeSchema = z.object({
  text: z.string(),
  color: z.array(z.number()),
  textColor: z.array(z.number()),
  title: z.string(),
});
/**
 * What the toolbar button shows: as the background reads it, colours as `[r, g, b, a]`, and as
 * the browser window draws the badge (`drawn`), which says whether all of its text shows.
 */
export type ToolbarBadge = z.infer<typeof toolbarBadgeSchema> & {
  /** Null in Chrome, whose toolbar no page or protocol can read. */
  drawn: DrawnBadge | null;
};

/**
 * Reads the toolbar button's badge and title through the background (e2e builds only), then the
 * badge the browser window draws.
 */
export async function readBadge(page: Page): Promise<ToolbarBadge> {
  const badge = toolbarBadgeSchema.parse(await probe(page, 'badge'));
  const id = builtManifest().browser_specific_settings?.gecko.id;
  if (E2E_BROWSER === 'chrome' || !id) return { ...badge, drawn: null };
  return { ...badge, drawn: await readDrawnBadge(page.browser(), id) };
}

/** The recording the page session is writing now (e2e builds expose the session). */
export async function currentRecordingId(page: MeetingDocument): Promise<string | null> {
  return page.evaluate(() => window.__zenRecorderPage?.snapshot().recordingId ?? null);
}

/** Remembers every MediaRecorder the page starts from now on, so a run can make one fail. */
export async function trackMediaRecorders(page: Page): Promise<void> {
  await page.evaluate(() => {
    const started: MediaRecorder[] = [];
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (this: MediaRecorder, timeslice?: number) {
      started.push(this);
      start.call(this, timeslice);
    };
    window.__e2eRecorders = started;
  });
}

/** Fires an `error` event on the last MediaRecorder the page started, as a broken encoder would. */
export async function failLastMediaRecorder(page: Page, message: string): Promise<void> {
  await page.evaluate((text) => {
    const recorder = window.__e2eRecorders?.at(-1);
    if (!recorder) throw new Error('no MediaRecorder was started');
    recorder.dispatchEvent(Object.assign(new Event('error'), { error: new Error(text) }));
  }, message);
}

/**
 * Makes every `VideoEncoder.encode` in the page throw from now on, as a lost GPU or a broken
 * encoder does: the recorder's next video frame fails. Returns the page's clock at that moment.
 */
export async function failVideoEncoder(page: Page, message: string): Promise<number> {
  return z.number().parse(
    await page.evaluate((text) => {
      VideoEncoder.prototype.encode = function (): void {
        throw new DOMException(text, 'EncodingError');
      };
      return Date.now();
    }, message),
  );
}

/**
 * Makes the Port drop while the page's next end notice (`page:recordingEnded`) is on its way, as an
 * event page that restarts at that moment does. The notice is held, the background
 * disconnects every tab's Port from its side (it does not notice, like a fresh event page), and the
 * notice is posted 100 ms later, while the bridge still waits its 1 s to reconnect. Every later
 * message goes through untouched. `window.__e2eEndReleased` turns true once the notice is posted,
 * and `window.__e2eEndNotices` counts the end notices the page posts. The recorder posts on its
 * private `MessagePort` (on the window, for a build from before it had one), and looks
 * `postMessage` up at every call, so both are wrapped.
 */
export async function dropPortOnNextEnd(page: Page): Promise<void> {
  // No named function inside the page: tsx would wrap it in a helper the page lacks. Functions
  // assigned to a property get no name.
  await page.evaluate(() => {
    const hold: { armed: boolean; send?: (post: () => void, message: unknown) => void } = {
      armed: true,
    };
    hold.send = (post, message) => {
      const isEndNotice =
        typeof message === 'object' &&
        message !== null &&
        'kind' in message &&
        message.kind === 'req' &&
        'type' in message &&
        message.type === 'page:recordingEnded';
      if (isEndNotice) window.__e2eEndNotices = (window.__e2eEndNotices ?? 0) + 1;
      if (!hold.armed || !isEndNotice) {
        post();
        return;
      }
      hold.armed = false;
      void window.__fixture.probe('ports:disconnect').then(() =>
        setTimeout(() => {
          post();
          window.__e2eEndReleased = true;
        }, 100),
      );
    };
    const windowPost = window.postMessage;
    const windowDescriptor: PropertyDescriptor = { configurable: true, writable: true };
    windowDescriptor.value = (...args: unknown[]) => {
      hold.send?.(() => Reflect.apply(windowPost, window, args), args[0]);
    };
    Object.defineProperty(window, 'postMessage', windowDescriptor);
    const portPost = MessagePort.prototype.postMessage;
    const portDescriptor: PropertyDescriptor = { configurable: true, writable: true };
    portDescriptor.value = function (this: MessagePort, ...args: unknown[]) {
      hold.send?.(() => Reflect.apply(portPost, this, args), args[0]);
    };
    Object.defineProperty(MessagePort.prototype, 'postMessage', portDescriptor);
  });
}

const videoStatsSchema = z.object({
  at: z.number(),
  debug: z.object({
    video: z.object({
      fps: z.number(),
      ticks: z.number(),
      busyTicks: z.number(),
      sums: z.object({
        find: z.number(),
        layout: z.number(),
        draw: z.number(),
        frame: z.number(),
        encode: z.number(),
        // Builds before the snapshot freezes were counted apart have none.
        frozen: z.number().default(0),
      }),
    }),
  }),
});

/**
 * The recorder's video statistics now, for `judgeFrameSpan`; fails when no recording with video
 * runs. The time is the page's own, read with the statistics: under load the round trip to the
 * page can take seconds.
 */
export async function sampleVideoStats(page: Page): Promise<VideoStatsSample> {
  const { at, debug } = videoStatsSchema.parse(
    await page.evaluate(() => ({ at: Date.now(), debug: window.__zenRecorderPage?.debug() })),
  );
  const { video } = debug;
  const { find, layout, draw, frame, encode, frozen } = video.sums;
  return {
    at,
    fps: video.fps,
    ticks: video.ticks,
    busyTicks: video.busyTicks,
    mainMs: find + layout + draw + frame + encode,
    frozenMs: frozen,
  };
}

/**
 * What the background's `background:state` probe says of each of the newest recordings. The
 * fields after `byteSize` are absent where the build or the recording has none: a build before
 * the field, a recording not saved yet, a save that did not fail.
 */
const storedRecordingsSchema = z.object({
  recordings: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      chunkCount: z.number(),
      byteSize: z.number(),
      // The chunks still in the store: none once the recording is saved.
      storedChunks: z.number().optional(),
      error: z.string().optional(),
      recovered: z.boolean().optional(),
      filename: z.string().optional(),
      notesState: z.string().optional(),
      notesFilename: z.string().optional(),
    }),
  ),
});

export type StoredRecording = z.infer<typeof storedRecordingsSchema>['recordings'][number];

/** A stored recording as a scenario prints it: its id, status, chunk count and size. */
export function briefStored(recording: StoredRecording | undefined) {
  if (recording === undefined) return undefined;
  const { id, status, chunkCount, byteSize } = recording;
  return { id, status, chunkCount, byteSize };
}

/** Every recording the background has stored, read through any of the extension's pages. */
export async function storedRecordings(page: MeetingDocument): Promise<StoredRecording[]> {
  return storedRecordingsSchema.parse(await probe(page, 'background:state')).recordings;
}

/** What the background has stored for recording `id`, read through any of the extension's pages. */
export async function storedRecording(
  page: MeetingDocument,
  id: string,
): Promise<StoredRecording | undefined> {
  return (await storedRecordings(page)).find((recording) => recording.id === id);
}

/** When the recording the page writes now started (epoch ms): time zero of its file. */
export async function recordingStartedAt(page: Page): Promise<number> {
  return z
    .number()
    .parse(await page.evaluate(() => window.__zenRecorderPage?.snapshot().recordingStartedAt));
}

const diagnosticsSchema = z.array(
  z.object({ at: z.number(), level: z.string(), source: z.string(), message: z.string() }),
);

/**
 * Lines of the persisted diagnostics log (what the popup's Diagnostics button copies), from
 * `since` (epoch ms) on: the log is the browser's, so it holds earlier scenarios' lines too.
 */
async function diagnostics(
  page: Page,
  source: 'page' | 'background',
  since: number,
): Promise<string[]> {
  const entries = diagnosticsSchema.safeParse(await probe(page, 'diagnostics'));
  if (!entries.success) return ['(this build has no diagnostics probe)'];
  return entries.data
    .filter((entry) => entry.source.startsWith(source) && entry.at >= since)
    .map(
      (entry) =>
        `${new Date(entry.at).toISOString().slice(11, 23)} ${entry.level}: ${entry.message}`,
    );
}

/**
 * Writes the extension's whole Diagnostics log (what the popup's Diagnostics button copies) to
 * `file`, read through a meeting page opened for it: what a failed run leaves for the person who
 * looks into it. It never throws; it says what it did, or why it could not.
 */
export async function saveDiagnostics(
  browser: Browser,
  url: string,
  file: string,
): Promise<string> {
  let page: Page | null = null;
  try {
    // The log may explain why a card never showed the tab's state: it needs the bridge only.
    page = await openMeeting(browser, url, { mountOnly: true });
    const entries = diagnosticsSchema.parse(await probe(page, 'diagnostics'));
    await writeFile(file, `${JSON.stringify(entries, null, 2)}\n`);
    return `diagnostics: ${entries.length} lines saved to ${path.relative(ROOT, file)}`;
  } catch (error) {
    return `diagnostics: not saved (${error instanceof Error ? error.message : String(error)})`;
  } finally {
    await page?.close().catch(() => undefined);
  }
}

/** The page's lines of the diagnostics log, from `since` (epoch ms) on. */
export const pageDiagnostics = (page: Page, since = 0): Promise<string[]> =>
  diagnostics(page, 'page', since);

/** The background's lines of the diagnostics log (saves, failures, warnings). */
export const backgroundDiagnostics = (page: Page): Promise<string[]> =>
  diagnostics(page, 'background', 0);

const receivedCspReportsSchema = z.array(z.object({ receivedAt: z.number(), body: z.string() }));
/** The fields of a `report-uri` report a run looks at; Firefox leaves out what does not apply. */
const cspReportSchema = z.object({
  'csp-report': z.object({
    'document-uri': z.string().default(''),
    'blocked-uri': z.string().default(''),
    'effective-directive': z.string().default(''),
    'script-sample': z.string().default(''),
  }),
});

export interface CspReport {
  documentUri: string;
  /** `eval` for code built from a string under `script-src`, else a URL or a keyword. */
  blockedUri: string;
  directive: string;
  /** For a Trusted Types sink: the sink, `|`, and the start of the value (`Function|(a) {…`). */
  sample: string;
}

/**
 * The Content Security Policy reports the fake meeting pages sent the fixture server from `since`
 * (epoch ms) on: what a service whose policy forbids eval would have been told.
 */
export async function cspReports(since: number): Promise<CspReport[]> {
  const response = await fetch(`http://localhost:${PORT}/csp-reports`);
  return receivedCspReportsSchema
    .parse(await response.json())
    .filter((received) => received.receivedAt >= since)
    .map(({ body }) => {
      const report = cspReportSchema.parse(JSON.parse(body))['csp-report'];
      return {
        documentUri: report['document-uri'],
        blockedUri: report['blocked-uri'],
        directive: report['effective-directive'],
        sample: report['script-sample'],
      };
    });
}

/** What the page's recorder says about its configuration, from a test build's debug view. */
const recorderConfigSchema = z.object({ configuredBy: z.string().nullable().optional() });

/**
 * Opens the page and waits until the fixture API is there and the recorder's status card shows
 * the tab's state: a card that is mounted but has had no update yet offers no button. The card
 * waits `cardMs` (the bridge reads the extension's storage first); when it does not come, the
 * error says which step of the bridge's start did not happen. `mountOnly` returns once the card
 * is mounted, for a page that only asks the bridge, which answers probes by then.
 */
export async function openMeeting(
  browser: Browser,
  url: string,
  { cardMs = 10_000, mountOnly = false }: { cardMs?: number; mountOnly?: boolean } = {},
): Promise<Page> {
  const page = await browser.newPage();
  const bridgesStarted: string[] = [];
  page.on('console', (msg) => {
    const text = msg.text();
    const bridge = /\[zen-recorder\] bridge (\w+) starting/.exec(text)?.[1];
    if (bridge) bridgesStarted.push(bridge);
    if (text.includes('zen-recorder') || text.includes('[fixture]'))
      console.log(`  [page] ${text}`);
  });
  await page.goto(url, { waitUntil: 'load' });
  await waitFor(
    'fixture api',
    () => page.evaluate(() => typeof window.__fixture === 'object'),
    10_000,
  );
  await waitFor(
    mountOnly ? 'the status card mounted' : "the status card's first update",
    () =>
      page.evaluate((stateWanted) => {
        const card = window.__fixture.overlayState();
        return card !== null && (!stateWanted || card.state !== undefined);
      }, !mountOnly),
    cardMs,
    async () => {
      const mounted = await page.evaluate(() => window.__fixture.overlayState() !== null);
      const debug = await page.evaluate(() => window.__zenRecorderPage?.debug() ?? null);
      const config = recorderConfigSchema.safeParse(debug);
      const recorder = debug === null ? null : { configuredBy: config.data?.configuredBy };
      return describeCardWait({ bridgesStarted, recorder, mounted });
    },
  );
  return page;
}

/**
 * How long the first meeting page of a new profile may wait for its status card. The bridge mounts
 * the card once it has read its settings from the extension's storage, and Firefox opens that
 * storage on the quota manager's one I/O thread, behind the databases and origins a new profile
 * sets up there first (some 55 disk syncs). On a CI runner whose disk was busy the read took
 * 12.9 s. With each sync of that thread slowed to 0.25 s the card came after 12.8 s, at 0.4 s
 * after 20.0 s, at 0.6 s after 29.8 s: this budget holds for a disk five times slower than that
 * runner's.
 */
const EXTENSION_READY_MS = 60_000;

/**
 * Waits until the extension installed in a new profile can read its storage from a meeting page:
 * a page at `url` mounts its status card and shows the tab's state on it. Until then, every page's card waits on the new profile's
 * storage, and the first scenario's page timed out on a busy runner. Run it after each install
 * in a new profile, before the first scenario page opens.
 */
export async function waitForExtensionReady(browser: Browser, url: string): Promise<void> {
  const started = Date.now();
  const page = await openMeeting(browser, url, { cardMs: EXTENSION_READY_MS });
  await page.close();
  console.log(
    `extension ready: a meeting page's status card showed the tab's state ${((Date.now() - started) / 1000).toFixed(1)} s after it opened`,
  );
}

const toastsSchema = z.array(z.object({ kind: z.string(), text: z.string() }));

/** Records every toast the recorder's overlay shows from now on: a toast leaves after 8 s. */
export async function watchToasts(page: Page): Promise<void> {
  await page.evaluate(() => {
    const toasts = window.__fixture.cardRoot()?.querySelector('.zr-toasts');
    if (!toasts) throw new Error('the overlay has no toast area');
    const seen: { kind: string; text: string }[] = [];
    window.__e2eToasts = seen;
    new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof HTMLElement) {
          seen.push({ kind: node.dataset['kind'] ?? '', text: node.textContent ?? '' });
        }
      }
    }).observe(toasts, { childList: true });
  });
}

/** The toasts the overlay showed since `watchToasts` ran. */
export const toastsOf = async (page: Page): Promise<{ kind: string; text: string }[]> =>
  toastsSchema.parse(await page.evaluate(() => window.__e2eToasts ?? []));

export async function listWebm(): Promise<string[]> {
  if (!existsSync(DOWNLOAD_DIR)) return [];
  const walk = async (dir: string): Promise<string[]> => {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return entry.name.endsWith('.webm') ? [full] : [];
      }),
    );
    return nested.flat();
  };
  return walk(DOWNLOAD_DIR);
}

/** Files saved since `before` was taken, without the optional raw copies. */
export async function newRecordings(before: ReadonlySet<string>): Promise<string[]> {
  return (await listWebm()).filter((file) => !before.has(file) && !file.includes(' raw.'));
}

/** Bytes of a finished download, or null while Firefox is still writing it (`.part` sibling). */
async function completedSize(file: string): Promise<number | null> {
  if (existsSync(`${file}.part`) || !existsSync(file)) return null;
  const { size } = await stat(file);
  return size > 0 ? size : null;
}

/**
 * Resolves once the download of `file` has finished: Firefox creates the target file empty and
 * fills it at the end, so a file that merely exists may still be unreadable.
 */
export async function waitForCompleteFile(file: string): Promise<string> {
  let previous: number | null = null;
  return waitFor(
    `complete file ${path.basename(file)}`,
    async () => {
      const size = await completedSize(file);
      const stable = size !== null && size === previous;
      previous = size;
      return stable ? file : null;
    },
    30_000,
  );
}

/** The first recording saved since `before` was taken, once it is completely written. */
export async function waitForNewRecording(
  before: ReadonlySet<string>,
  matches: (file: string) => boolean = () => true,
): Promise<string> {
  const file = await waitFor(
    'saved file',
    async () => (await newRecordings(before)).find(matches),
    60_000,
  );
  return waitForCompleteFile(file);
}

export function ffprobe(file: string): string {
  try {
    return execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration,size:stream=codec_name,sample_rate,channels',
        '-of',
        'compact',
        file,
      ],
      { encoding: 'utf8' },
    )
      .trim()
      .replace(/\n/g, ' | ');
  } catch (error) {
    return `ffprobe unavailable/failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/**
 * RMS level (dBFS) of `file`'s audio around `frequencyHz`, between `fromS` and `toS` seconds of
 * its timeline: two narrow band-pass stages keep a tone and drop the fixtures' other tone (440 Hz
 * against the fake microphone's 1 kHz, about 50 dB down). `-Infinity` for digital silence.
 */
export function toneLevel(file: string, frequencyHz: number, fromS: number, toS: number): number {
  const band = `bandpass=f=${frequencyHz}:t=q:w=10`;
  // astats writes its summary to stderr.
  const output = analyseAudio(
    file,
    `${audioSpan(fromS, toS)},${band},${band},astats=measure_perchannel=none`,
  );
  const level = /RMS level dB: (-inf|-?[\d.]+)/.exec(output)?.[1];
  if (level === undefined) throw new Error(`no audio level from ffmpeg for ${file}: ${output}`);
  return level === '-inf' ? Number.NEGATIVE_INFINITY : Number(level);
}

/** Where each track of a saved file ends, in seconds (null when the file has no such track). */
export async function trackEnds(
  file: string,
): Promise<{ audioS: number | null; videoS: number | null }> {
  const input = new Input({ source: new FilePathSource(file), formats: ALL_FORMATS });
  try {
    const audio = await input.getPrimaryAudioTrack();
    const video = await input.getPrimaryVideoTrack();
    return {
      audioS: audio ? await audio.computeDuration() : null,
      videoS: video ? await video.computeDuration() : null,
    };
  } finally {
    input.dispose();
  }
}

/** ffmpeg's analysis of the file's audio through `filter` (what it prints on stderr). */
function analyseAudio(file: string, filter: string): string {
  const run = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', filter, '-f', 'null', '-'],
    { encoding: 'utf8' },
  );
  if (run.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${run.stderr}`);
  return run.stderr;
}

/**
 * The filters that keep the audio between `fromS` and `toS`, cut from the decoded audio. Seeking
 * the input (`-ss` before `-i`) lands on a video key frame, so a file whose video starts after its
 * audio lost the seconds before it (ffmpeg: "Output file is empty").
 */
const audioSpan = (fromS: number, toS: number): string =>
  `aresample=48000,atrim=start=${fromS}:end=${toS}`;

/** Silent stretches of the audio (below -50 dBFS for at least `minS`), as [start, duration] in s. */
export function silences(file: string, minS: number): [number, number][] {
  const output = analyseAudio(file, `silencedetect=noise=-50dB:d=${minS}`);
  return [...output.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)].map(
    (match) => {
      const duration = Number(match[2]);
      return [Number((Number(match[1]) - duration).toFixed(2)), duration];
    },
  );
}

/**
 * RMS level (dBFS) of every `stepS` slice of the audio between `fromS` and `toS`, in order:
 * the level over time, so a stretch without sound shows where it is. `-Infinity` for digital
 * silence; a span past the end of the audio has no slices.
 */
export function levelsOverTime(file: string, fromS: number, toS: number, stepS: number): number[] {
  const samples = Math.round(stepS * 48_000);
  const output = analyseAudio(
    file,
    `${audioSpan(fromS, toS)},asetnsamples=n=${samples}:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
  );
  return [...output.matchAll(/lavfi\.astats\.Overall\.RMS_level=(-inf|-?[\d.]+)/g)].map((match) =>
    match[1] === '-inf' ? Number.NEGATIVE_INFINITY : Number(match[1]),
  );
}

/** Mean level of the audio between `fromS` and `toS` in dBFS; null when that span has no audio. */
export function meanVolume(file: string, fromS: number, toS: number): number | null {
  const output = analyseAudio(file, `${audioSpan(fromS, toS)},volumedetect`);
  const level = /mean_volume: (-?[\d.]+) dB/.exec(output)?.[1];
  return level === undefined ? null : Number(level);
}

export interface WebmInfo {
  bytes: number;
  durationS: number;
  tracks: number;
  video: { codec: string | null; width: number; height: number; frames: number } | null;
}

export async function inspectWebm(file: string): Promise<WebmInfo> {
  const bytes = (await stat(file)).size;
  const input = new Input({ source: new FilePathSource(file), formats: ALL_FORMATS });
  try {
    const durationS = await input.computeDuration();
    const tracks = (await input.getTracks()).length;
    const videoTrack = await input.getPrimaryVideoTrack();
    const video = videoTrack
      ? {
          codec: videoTrack.codec,
          width: videoTrack.codedWidth,
          height: videoTrack.codedHeight,
          frames: (await videoTrack.computePacketStats()).packetCount,
        }
      : null;
    return { bytes, durationS, tracks, video };
  } finally {
    input.dispose();
  }
}

export function describeWebm(info: WebmInfo): string {
  const video = info.video
    ? `, video ${info.video.codec} ${info.video.width}x${info.video.height} ${info.video.frames} frames`
    : '';
  return `${info.bytes} bytes, ${info.durationS.toFixed(1)} s, ${info.tracks} track(s)${video}`;
}

/** Socket of the private test audio server (`scripts/test-audio.sh`). */
const TEST_AUDIO_SOCKET = path.join(
  (process.env['XDG_RUNTIME_DIR'] ?? `/run/user/${process.getuid?.() ?? 1000}`).replace(/\/$/, ''),
  'zen-recorder-pulse/native',
);

/**
 * Chooses the audio server for the browsers: `E2E_PULSE_SERVER` when given, else the private test
 * server when it is up, else whatever the environment already says (WSLg's server under WSL2). It
 * has to be this process's environment: an explicit `env` for `puppeteer.launch` made recordings
 * silent.
 */
export function selectAudioServer(): string {
  const chosen =
    process.env['E2E_PULSE_SERVER'] ??
    (existsSync(TEST_AUDIO_SOCKET) ? `unix:${TEST_AUDIO_SOCKET}` : process.env['PULSE_SERVER']);
  if (chosen) process.env['PULSE_SERVER'] = chosen;
  return chosen ?? 'system default';
}

/**
 * Fails fast when the browser cannot run its audio graph (no usable audio output: on WSL2 the
 * WSLg PulseAudio server sometimes refuses connections). Without it every AudioContext stays
 * suspended, recordings have no audio and the scenarios fail in misleading ways.
 */
export async function assertAudioWorks(browser: Browser, url: string): Promise<void> {
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: 'load' });
    const running = await page.evaluate(`(async () => {
      const context = new AudioContext();
      for (let i = 0; i < 40 && !(context.state === 'running' && context.currentTime > 0); i++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      const ok = context.state === 'running' && context.currentTime > 0;
      await context.close();
      return ok;
    })()`);
    if (running !== true) {
      throw new Error(
        'the browser cannot play audio, so nothing can be recorded: start the private audio ' +
          'server with `scripts/test-audio.sh start` (`setup` once) and run again',
      );
    }
  } finally {
    await page.close();
  }
}

/**
 * Starts the test browser. With `profileDir` it keeps its profile there, so the same folder can
 * start it again as a restart would. The extension is temporary and is installed again after each
 * start; two prefs keep its id and its storage (its recordings) whenever Firefox uninstalls it,
 * which otherwise clears both (Gecko's `Extension.sys.mjs`). `prefs` go on top of the test prefs.
 * Only under the browser lock: a run takes it at its start (`holdBrowserLock`), and a script that
 * did not takes it here.
 */
export async function launch(
  options: {
    profileDir?: string;
    prefs?: Record<string, boolean | number | string>;
    /** The browser's setting to ask where to save each file, on. */
    askWhereToSave?: boolean;
    /** Headless or not, whatever `E2E_HEADLESS` says. */
    headless?: boolean;
    /** A contrast theme's forced colors: in Chrome its high-contrast mode, in Firefox its override. */
    forcedColors?: boolean;
    /** The browser's default font size in pixels (its Settings' font size), 16 by default. */
    fontSize?: number;
  } = {},
): Promise<Browser> {
  await holdBrowserLock();
  if (E2E_BROWSER === 'chrome') {
    return launchChrome({
      ...(options.profileDir ? { profileDir: options.profileDir } : {}),
      downloadDir: DOWNLOAD_DIR,
      e2eDir: E2E_DIR,
      askWhereToSave: options.askWhereToSave ?? false,
      ...(options.headless === undefined ? {} : { headless: options.headless }),
      forcedColors: options.forcedColors ?? false,
      ...(options.fontSize === undefined ? {} : { fontSize: options.fontSize }),
    });
  }
  // WebDriver BiDi may then reach the browser window (`evaluateInChrome`), as no page can. Firefox
  // 159 reads this only from the environment: it removed the `--remote-allow-system-access` flag
  // (Bugzilla 2054896), and 154 to 158 read the variable as well. Set here, the browser inherits it
  // with the rest of this process's environment, its audio server included.
  process.env['MOZ_REMOTE_ALLOW_SYSTEM_ACCESS'] = '1';
  return puppeteer.launch({
    browser: 'firefox',
    executablePath: FIREFOX,
    headless: options.headless ?? process.env['E2E_HEADLESS'] !== '0',
    enableExtensions: true,
    ...(options.profileDir ? { userDataDir: options.profileDir } : {}),
    extraPrefsFirefox: {
      ...(options.profileDir
        ? {
            'extensions.webextensions.keepStorageOnUninstall': true,
            'extensions.webextensions.keepUuidOnUninstall': true,
          }
        : {}),
      'media.navigator.streams.fake': true,
      'media.navigator.permission.disabled': true,
      'permissions.default.camera': 1,
      'permissions.default.microphone': 1,
      'xpinstall.signatures.required': false,
      'media.autoplay.default': 0,
      'media.autoplay.blocking_policy': 0,
      'media.autoplay.block-webaudio': false,
      'browser.download.dir': DOWNLOAD_DIR,
      'browser.download.folderList': 2,
      // Firefox's "Always ask you where to save files" is this one, off.
      'browser.download.useDownloadDir': options.askWhereToSave !== true,
      'browser.download.alwaysOpenPanel': false,
      'browser.download.manager.showWhenStarting': false,
      // Settings → Colors → Override the colors specified by the page: Always. Firefox forces its
      // colours on every page then, and `forced-colors: active` matches, as under a contrast theme.
      ...(options.forcedColors ? { 'browser.display.document_color_use': 2 } : {}),
      // Settings → Fonts → Size, for pages in Latin script: the extension's pages are in English.
      ...(options.fontSize === undefined
        ? {}
        : { 'font.size.variable.x-western': options.fontSize }),
      ...options.prefs,
    },
  });
}
