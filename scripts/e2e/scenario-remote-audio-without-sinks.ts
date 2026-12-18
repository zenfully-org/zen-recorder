/**
 * Scenario 91: the recorder takes the remote participant's audio through its audio graph alone →
 * it plays no media element of its own, and the remote audio is in the file even once the page
 * stops playing it. Firefox feeds a remote WebRTC track into a `MediaStreamAudioSourceNode`
 * whether or not an element plays it: the media graph pulls the track's audio while its
 * transceiver receives, and the source node takes it from the graph. The mixer used to play
 * every track it mixed on a muted `<audio>` element, which some other engines need, and which
 * the page could see.
 *
 * A script of the page notes every `<audio>` element played with a stream, and whether the
 * recorder played it: in a stack the page reads, Firefox names the frames of a MAIN-world content
 * script `<anonymous code>`, and the fake page's own frames by its URL. Where the remote audio is a
 * WebRTC track, the page then stops its own elements, so the recorder's graph is the track's only
 * consumer. It is on the Meet and Teams pages, and on Zoom's in Chrome, where the real client
 * receives the voices as WebRTC tracks too. Zoom's client in Firefox decodes them itself, and the
 * element is how the remote audio exists at all: the recorder captures what it plays, and it keeps
 * playing. The scenario wants the fake Zoom page to take the way the real client takes in the
 * browser, so the run tests the path people's calls take.
 *
 * Chrome hears a remote WebRTC track in Web Audio only while a media element plays it (crbug
 * 121673), so there the recorder plays each track it mixes on a muted element of its own, and the
 * scenario wants one, and the remote audio in the file once the page's own elements stopped.
 * Chrome names the frames of a MAIN-world content script by the extension's URL.
 */
import path from 'node:path';
import {
  describeWebm,
  E2E_BROWSER,
  inspectWebm,
  listWebm,
  openMeeting,
  recordingStarted,
  sleep,
  toneLevel,
  waitFor,
  waitForNewRecording,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';

/** The remote side's tone (`fake-peer.html`, and the Zoom page's own). */
const REMOTE_TONE_HZ = 440;
/** The tone through the mixer sits around -15 dBFS; the band without it stays below -55. */
const TONE_FLOOR_DB = -40;

/** How the other participants' voice reaches the page: a WebRTC track, or decoded by the page. */
type FarEnd = 'webrtc-track' | 'worklet';

declare module './harness' {
  interface FixtureApi {
    /** The fake Zoom page's: how its far end's voice reaches it. */
    farEnd?(): FarEnd;
  }
}

/** The way Zoom's real client takes the voices in each browser (seen live in both). */
const ZOOM_FAR_END: Record<typeof E2E_BROWSER, FarEnd> = {
  firefox: 'worklet',
  chrome: 'webrtc-track',
};

export async function scenarioRemoteAudioWithoutSinks({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 91: the remote audio reaches the file through the recorder's audio graph alone, with no media element of the recorder's`,
  );
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  // No named function inside the page: tsx would wrap it in a helper the page lacks.
  await page.evaluate(() => {
    const played: { byRecorder: boolean; element: HTMLAudioElement }[] = [];
    Reflect.set(window, '__e2ePlayed', played);
    const play = HTMLMediaElement.prototype.play;
    const descriptor: PropertyDescriptor = { configurable: true, writable: true };
    descriptor.value = function (this: HTMLMediaElement, ...args: unknown[]) {
      if (this instanceof HTMLAudioElement && this.srcObject instanceof MediaStream) {
        // The first frame is this function's own.
        const callers = (new Error().stack ?? '').split('\n').slice(1).join('\n');
        const byRecorder =
          callers.includes('<anonymous code>') || callers.includes('chrome-extension://');
        played.push({ byRecorder, element: this });
      }
      return Reflect.apply(play, this, args);
    };
    Object.defineProperty(HTMLMediaElement.prototype, 'play', descriptor);
  });
  await page.click('#start');
  await waitFor('recording started', () => recordingStarted(page), 20_000);
  const startedAt = Date.now();
  const farEnd: FarEnd =
    target.id === 'zoom'
      ? await page.evaluate(() => window.__fixture.farEnd?.() ?? 'worklet')
      : 'webrtc-track';
  if (target.id === 'zoom' && farEnd !== ZOOM_FAR_END[E2E_BROWSER]) {
    throw new Error(
      `the fake page's far end is ${farEnd}, where Zoom's client in ${E2E_BROWSER} takes ${ZOOM_FAR_END[E2E_BROWSER]}`,
    );
  }
  await sleep(3_000);
  const stoppedByPage =
    farEnd === 'worklet'
      ? 0
      : await page.evaluate(() => {
          const played: unknown = Reflect.get(window, '__e2ePlayed');
          if (!Array.isArray(played)) return 0;
          let stopped = 0;
          for (const entry of played) {
            if (entry.byRecorder || !(entry.element instanceof HTMLAudioElement)) continue;
            entry.element.pause();
            entry.element.srcObject = null;
            stopped += 1;
          }
          return stopped;
        });
  const pageQuietFromS = (Date.now() - startedAt) / 1000;
  await sleep(4_000);
  await page.evaluate(() => window.__fixture.hangup());
  const file = await waitForNewRecording(before);
  const sinks = await page.evaluate(() => {
    const played: unknown = Reflect.get(window, '__e2ePlayed');
    return Array.isArray(played) ? played.filter((entry) => entry.byRecorder === true).length : 0;
  });
  await page.close();
  const info = await inspectWebm(file);
  const level = toneLevel(file, REMOTE_TONE_HZ, pageQuietFromS + 1, pageQuietFromS + 3);
  console.log(`  saved: ${path.basename(file)} → ${describeWebm(info)}`);
  console.log(
    `  far end: ${farEnd}; elements the recorder played: ${sinks}; elements of the page stopped: ${stoppedByPage}; remote tone ${level.toFixed(1)} dBFS from ${(pageQuietFromS + 1).toFixed(1)} s`,
  );
  if (E2E_BROWSER === 'firefox' && sinks > 0) {
    throw new Error(`the recorder played ${sinks} media element(s) of its own`);
  }
  if (E2E_BROWSER === 'chrome' && farEnd === 'webrtc-track' && sinks === 0) {
    throw new Error('the recorder played no element for the remote track, which Chrome needs');
  }
  if (!(level > TONE_FLOOR_DB)) {
    throw new Error(
      `the remote tone is missing from the file (${level.toFixed(1)} dBFS, expected above ${TONE_FLOOR_DB})`,
    );
  }
}

export const registration = {
  name: '91',
  after: '3',
  scenario: scenarioRemoteAudioWithoutSinks,
} satisfies ScenarioRegistration;
