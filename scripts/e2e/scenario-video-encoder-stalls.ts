/**
 * E2e scenario 135, run against every provider's fixture page right after scenario 37: a video
 * encoder that stops answering is replaced, in the same file, and nothing of the meeting is lost.
 *
 * When Chrome's GPU process crashes (after a graphics driver update or reset, for one), the
 * page's `VideoEncoder` keeps the frames of the recorder's canvas it was handed around the crash,
 * never outputs one again and never reports an error: its queue only grows, and a flush never
 * settles. Everything waited on it: the video stopped, the muxer held the audio for video that
 * never came, so nothing more was stored, and Stop waited for good on the flush, the card on
 * "Stopping", until the tab closed and saved the file up to the crash. CI's Chrome has no GPU to
 * crash, so a test fault does what the crashed encoder did: every encoder configured before it
 * keeps each frame it is given (its `encodeQueueSize` counts them) and never settles a flush, and
 * an encoder configured after it works.
 *
 * Wants, after Stop: the recording saved, in one file; video frames on both sides of the fault;
 * the microphone's tone in the file across the fault, and no silence; and the page's Diagnostics
 * saying a new encoder took over.
 */
import path from 'node:path';
import { ALL_FORMATS, EncodedPacketSink, FilePathSource, Input } from 'mediabunny';
import {
  currentRecordingId,
  describeWebm,
  inspectWebm,
  listWebm,
  newRecordings,
  openMeeting,
  pageDiagnostics,
  pressCardButton,
  recordingStartedAt,
  silences,
  sleep,
  storedRecording,
  toneLevel,
  waitFor,
  waitForCompleteFile,
} from './harness';
import type { ScenarioContext, ScenarioRegistration } from './order-scenarios';
import { meetingUrl } from './targets';
import { waitForEveryTrack } from './wait-for-every-track';

/** The fake microphone's tone, in both browsers. */
const MIC_HZ = 1000;
/** How long the run records before and after the fault. */
const BEFORE_MS = 4_000;
const AFTER_MS = 10_000;
/** How long a Stop may take to save the file: the usual save, far from a wait for good. */
const SAVE_MS = 30_000;
/** The video may stand still this long around the fault: the encoder's watch, then its restart. */
const LONGEST_VIDEO_GAP_S = 6;
/** What the page's Diagnostics say when a new encoder takes over. */
const NEW_ENCODER = /no frame for \d+ s.*a new one/;

/**
 * Every `VideoEncoder` the page configured before this call keeps each frame it is given from now
 * on, and never settles a flush, as Chrome's did once its GPU process crashed. One configured
 * after it works.
 */
async function holdRunningVideoEncoders(page: ScenarioPage): Promise<void> {
  await page.evaluate(() => {
    const proto = VideoEncoder.prototype;
    const working = new WeakSet<VideoEncoder>();
    const held = new WeakMap<VideoEncoder, number>();
    const configure = proto.configure;
    proto.configure = function (this: VideoEncoder, config: VideoEncoderConfig): void {
      working.add(this);
      configure.call(this, config);
    };
    const encode = proto.encode;
    proto.encode = function (
      this: VideoEncoder,
      frame: VideoFrame,
      options?: VideoEncoderEncodeOptions,
    ): void {
      if (working.has(this)) {
        encode.call(this, frame, options);
        return;
      }
      held.set(this, (held.get(this) ?? 0) + 1);
    };
    const flush = proto.flush;
    proto.flush = function (this: VideoEncoder): Promise<void> {
      return working.has(this) ? flush.call(this) : new Promise<void>(() => undefined);
    };
    const queue = Object.getOwnPropertyDescriptor(proto, 'encodeQueueSize');
    const descriptor: PropertyDescriptor = { configurable: true };
    descriptor.get = function (this: VideoEncoder): number {
      if (working.has(this)) return Number(queue?.get?.call(this) ?? 0);
      return held.get(this) ?? 0;
    };
    Object.defineProperty(proto, 'encodeQueueSize', descriptor);
  });
}

type ScenarioPage = Awaited<ReturnType<typeof openMeeting>>;

/** The times of the video frames in `file`, in seconds, in file order. */
async function videoFrameTimes(file: string): Promise<number[]> {
  const input = new Input({ source: new FilePathSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return [];
    const times: number[] = [];
    const sink = new EncodedPacketSink(track);
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      times.push(packet.timestamp);
    }
    return times;
  } finally {
    input.dispose();
  }
}

/** Video frames on both sides of the fault (at `faultS` into the file), and no long still. */
async function checkVideo(file: string, faultS: number, stopS: number): Promise<string[]> {
  const times = await videoFrameTimes(file);
  const beforeFault = times.filter((t) => t > faultS - 2 && t <= faultS).length;
  const afterFault = times.filter((t) => t > faultS + LONGEST_VIDEO_GAP_S && t < stopS - 0.5);
  const gaps = times.slice(1).map((t, i) => t - (times[i] ?? t));
  const longest = Math.max(0, ...gaps);
  console.log(
    `  video: ${beforeFault} frames in the 2 s before the fault, ${afterFault.length} from ${LONGEST_VIDEO_GAP_S} s after it to the stop, the longest still ${longest.toFixed(2)} s`,
  );
  return [
    ...(beforeFault === 0 ? ['no video frame before the fault'] : []),
    ...(afterFault.length === 0 ? ['no video frame after the fault: the video stopped'] : []),
    ...(longest > LONGEST_VIDEO_GAP_S ? [`the video stood still ${longest.toFixed(2)} s`] : []),
  ];
}

/** The microphone's tone across the fault, and no silence anywhere after the first second. */
function checkAudio(file: string, faultS: number, stopS: number): string[] {
  const mic = toneLevel(file, MIC_HZ, faultS - 1, Math.min(stopS, faultS + AFTER_MS / 1000) - 0.5);
  const quiet = silences(file, 0.3).filter(([start]) => start > 1);
  console.log(
    `  audio: the microphone ${mic.toFixed(1)} dB across the fault, silences ${JSON.stringify(quiet)}`,
  );
  return [
    ...(mic < -50 ? [`the microphone ${mic.toFixed(1)} dB across the fault`] : []),
    ...(quiet.length > 0 ? [`silences ${JSON.stringify(quiet)}`] : []),
  ];
}

/** What the saved file gets wrong about the seconds around the fault. */
async function checkFile(file: string, faultS: number, stopS: number): Promise<string[]> {
  const info = await inspectWebm(await waitForCompleteFile(file));
  console.log(`  file: ${path.basename(file)} → ${describeWebm(info)}`);
  return [...(await checkVideo(file, faultS, stopS)), ...checkAudio(file, faultS, stopS)];
}

export async function scenarioVideoEncoderStalls({
  browser,
  target,
}: ScenarioContext): Promise<void> {
  console.log(
    `▶ ${target.id} scenario 135: the video encoder stops answering mid-recording → a new one, in the same file`,
  );
  const before = new Set(await listWebm());
  const page = await openMeeting(browser, meetingUrl(target));
  await page.click('#start');
  const id = await waitFor('recording', () => currentRecordingId(page), 20_000);
  await waitForEveryTrack(page, id);
  const startedAt = await recordingStartedAt(page);
  await sleep(BEFORE_MS);
  await holdRunningVideoEncoders(page);
  const faultS = (Date.now() - startedAt) / 1000;
  console.log(`  every running video encoder holds its frames from ${faultS.toFixed(1)} s`);
  await sleep(AFTER_MS);
  await pressCardButton(page, 'Stop');
  const stopS = (Date.now() - startedAt) / 1000;
  const problems: string[] = [];
  const saved = await waitFor(
    'the recording saved',
    async () => {
      const stored = await storedRecording(page, id);
      return stored?.status === 'saved' || stored?.status === 'failed' ? stored : null;
    },
    SAVE_MS,
  ).catch(async () => {
    const stored = await storedRecording(page, id);
    problems.push(
      `Stop saved nothing within ${SAVE_MS / 1000} s: the recording is ${stored?.status}`,
    );
    return null;
  });
  const lines = await pageDiagnostics(page);
  const told = lines.filter((line) => NEW_ENCODER.test(line));
  console.log(`  Diagnostics: ${told.length > 0 ? told.join(' | ') : 'no new encoder'}`);
  if (told.length === 0) problems.push('the Diagnostics name no new video encoder');
  await page.close();
  const files = await newRecordings(before);
  if (saved !== null && files.length !== 1)
    problems.push(`${files.length} files for one recording`);
  const [file] = files;
  if (saved !== null && file !== undefined)
    problems.push(...(await checkFile(file, faultS, stopS)));
  if (problems.length > 0) throw new Error(problems.join('; '));
}

export const registration = {
  name: '135',
  // Beside scenario 37, the video encoder that fails with an error.
  after: '37',
  scenario: scenarioVideoEncoderStalls,
} satisfies ScenarioRegistration;
