/**
 * The user's own tile, floated over the remote participant's and painted one colour, and how much
 * of it the saved file shows in its last second (e2e scenarios 59 and 112).
 *
 * The fixture floats the user's tile over the bottom-right corner of the remote tile, later in the
 * document so that the page paints it on top (as a self view does), its camera painted full
 * magenta, which nothing else on the fixtures paints. The compositor draws every tile where the
 * page shows it, so the middle of that tile in the file must show the colour. A snapshot of a
 * worker's canvas that blocks the page makes the recorder draw that canvas as a placeholder for a
 * while (a new worker canvas's first snapshot can, on a busy runner): the recording stops only once
 * the last such hold has ended, so its last second shows the tiles themselves.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { Page } from 'puppeteer';
import { z } from 'zod';
import {
  currentRecordingId,
  describeWebm,
  inspectWebm,
  listWebm,
  openMeeting,
  pressCardButton,
  probe,
  type Rect,
  sleep,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext } from './order-scenarios';
import { readCanvasHoldsEnd } from './read-canvas-holds-end';
import { meetingUrl } from './targets';

declare module './harness' {
  interface FixtureApi {
    /**
     * In a call: floats the user's own tile over the bottom-right corner of the remote
     * participant's, later in the document so that the page paints it on top (as a self view
     * does), its camera painted `colour` and nothing else. Returns both pictures' on-screen rects,
     * null outside a call.
     */
    floatSelfView(colour: string): { self: Rect; remote: Rect } | null;
  }
}

/** The self view's colour: full magenta, which nothing else on the fixtures paints. */
const COLOUR = [255, 0, 255] as const;
/** How far a pixel may be from it, on every channel, to count (lossy coding, the colour tag). */
const RADIUS = 48;
/** The share of the self view's middle that must show its colour. */
const MIN_SHARE = 0.9;
/** How long after a hold the recording goes on: the file's last second, and the next frame. */
const PAST_HOLD_MS = 1_500;
/** How long to wait for holds at most: a canvas that keeps blocking is held 5, 10, 20 s… */
const HOLDS_WAIT_MS = 40_000;

const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
const floatedSchema = z.object({ self: rectSchema, remote: rectSchema });
const videoModeSchema = z.object({ videoMode: z.literal('tiles') });

/** Floats the user's tile, painted the colour, over the remote one; returns both rects. */
async function floatSelfView(page: Page): Promise<{ self: Rect; remote: Rect }> {
  const colour = `#${COLOUR.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  const floated = floatedSchema
    .nullable()
    .parse(await page.evaluate((c) => window.__fixture.floatSelfView(c), colour));
  if (!floated) throw new Error('the fixture could not float the self view');
  return floated;
}

/**
 * Where the middle half of the self view lies in the file's frames. The compositor mirrors the
 * page: the union of the tiles' rects (here the remote tile's, the self view lies inside it) scaled
 * to fit the frame and centred.
 */
function selfViewInFile(
  floated: { self: Rect; remote: Rect },
  frame: { width: number; height: number },
): Rect {
  const { self, remote } = floated;
  const scale = Math.min(frame.width / remote.width, frame.height / remote.height);
  const left = (frame.width - remote.width * scale) / 2 + (self.x - remote.x) * scale;
  const top = (frame.height - remote.height * scale) / 2 + (self.y - remote.y) * scale;
  const width = self.width * scale;
  const height = self.height * scale;
  return {
    x: Math.round(left + width / 4),
    y: Math.round(top + height / 4),
    width: Math.round(width / 2),
    height: Math.round(height / 2),
  };
}

/** The share of `area`'s pixels, in the file's last second, within `RADIUS` of the colour. */
function colourShare(file: string, area: Rect): number {
  const crop = `crop=${area.width}:${area.height}:${area.x}:${area.y}`;
  const rgb = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-sseof', '-1', '-i', file, '-frames:v', '1'].concat([
      '-vf',
      `${crop},format=rgb24`,
      '-f',
      'rawvideo',
      'pipe:1',
    ]),
    { maxBuffer: 16 * 1024 * 1024 },
  );
  let near = 0;
  for (let at = 0; at + 2 < rgb.length; at += 3) {
    const pixel = [rgb[at] ?? 0, rgb[at + 1] ?? 0, rgb[at + 2] ?? 0];
    if (pixel.every((value, channel) => Math.abs(value - (COLOUR[channel] ?? 0)) <= RADIUS)) near++;
  }
  return near / (area.width * area.height);
}

/**
 * Waits until every canvas hold the page logged has ended `PAST_HOLD_MS` ago, reading the log
 * again after each wait (a canvas that blocks again is held again), for `HOLDS_WAIT_MS` at most.
 */
async function waitPastCanvasHolds(page: Page): Promise<void> {
  const deadline = Date.now() + HOLDS_WAIT_MS;
  for (;;) {
    const end = readCanvasHoldsEnd(await probe(page, 'diagnostics'));
    const until = Math.min((end ?? 0) + PAST_HOLD_MS, deadline);
    if (until <= Date.now()) return;
    console.log(`    a canvas is held as a placeholder: recording ${until - Date.now()} ms more`);
    await sleep(until - Date.now());
  }
}

/**
 * Records a call with the user's tile floated and painted the colour, runs `meanwhile` with the
 * page, stops once no canvas is held, and fails with `fault` when less than 90 % of the tile's
 * middle shows the colour in the file's last second.
 */
export async function recordFloatedSelfView(
  { browser, target }: ScenarioContext,
  meanwhile: (page: Page) => Promise<void>,
  fault: string,
): Promise<void> {
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  if (!videoModeSchema.safeParse(await probe(page, 'settings:video-on')).success) {
    throw new Error('could not switch video on through the debug probe');
  }
  await page.click('#start');
  await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitFor(
    'two tiles',
    async () => (await page.evaluate(() => window.__fixture.tileCount())) >= 2,
    20_000,
  );
  // The remote participant's video arrives a moment after the call starts.
  await sleep(2_000);
  const floated = await floatSelfView(page);
  await meanwhile(page);
  await waitPastCanvasHolds(page);
  await pressCardButton(page, 'Stop');
  const file = await waitForNewRecording(before);
  await page.close();

  const info = await inspectWebm(file);
  console.log(`  ${path.basename(file)} → ${describeWebm(info)}`);
  if (!info.video) throw new Error('the saved file has no video');
  const area = selfViewInFile(floated, info.video);
  const share = colourShare(file, area);
  const shown = `${(share * 100).toFixed(1)} % of its middle shows its colour`;
  console.log(
    `    self view at ${area.x},${area.y} ${area.width}x${area.height} in the file: ${shown}`,
  );
  if (share < MIN_SHARE) throw new Error(`${fault}: ${shown}, ${MIN_SHARE * 100} % expected`);
}
