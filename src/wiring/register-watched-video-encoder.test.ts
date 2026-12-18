import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  canEncodeVideo,
  EncodedPacketSink,
  Input,
  Output,
  VideoSample,
  VideoSampleSource,
  WebMOutputFormat,
} from 'mediabunny';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VideoEncoderClaim } from '@/lib/video/create-watched-video-encoder';
import { createFakeVideoEncoders } from '@/test/fakes/create-fake-video-encoders';
import { registerWatchedVideoEncoder } from './register-watched-video-encoder';

const FRAME_S = 1 / 15;

/** The browser frame of a sample, as Mediabunny makes one: its time and whether it was closed. */
const FakeVideoFrame = class {
  readonly timestamp: number;
  closed = false;
  constructor(_data: unknown, init: { timestamp: number }) {
    this.timestamp = init.timestamp;
  }
  close(): void {
    this.closed = true;
  }
};

function setup() {
  vi.stubGlobal('VideoFrame', FakeVideoFrame);
  const encoders = createFakeVideoEncoders();
  // Built from `any` on purpose: a double only has the members the code under test touches.
  const win: Window & typeof globalThis = Object.assign(Object.create(null), {
    VideoEncoder: function VideoEncoder(callbacks: Parameters<typeof encoders.create>[0]) {
      return encoders.create(callbacks);
    },
  });
  const claim = registerWatchedVideoEncoder(win);
  const lines: string[] = [];
  const stops: string[] = [];
  const recording: VideoEncoderClaim = {
    every: () => () => stops.push('watch'),
    now: () => 0,
    onLog: (line) => lines.push(line),
  };
  return { encoders, claim, recording, lines, stops };
}

const sampleAt = (seconds: number): VideoSample =>
  new VideoSample(new Uint8Array(16), {
    format: 'RGBX',
    codedWidth: 2,
    codedHeight: 2,
    timestamp: seconds,
    duration: FRAME_S,
  });

describe('registerWatchedVideoEncoder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('leaves the question of what the browser can encode to the browser', async () => {
    setup();
    // No WebCodecs here: only an encoder that claimed every configuration would say yes.
    expect(await canEncodeVideo('vp9', { width: 640, height: 360, bitrate: 1_000_000 })).toBe(
      false,
    );
  });

  it("encodes a claimed track with the browser's encoder, into the file", async () => {
    const { encoders, claim, recording, stops } = setup();
    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    const video = new VideoSampleSource({
      codec: 'vp9',
      bitrate: 1_000_000,
      onEncoderConfig: (config) => claim(config, recording),
    });
    output.addVideoTrack(video, { frameRate: 15 });
    await output.start();
    for (let i = 0; i < 3; i += 1) {
      const sample = sampleAt(i * FRAME_S);
      await video.add(sample);
      sample.close();
    }
    const encoder = await vi.waitFor(() => {
      const made = encoders.made[0];
      if (made?.waiting.length !== 3) throw new Error('the frames are not there yet');
      return made;
    });
    expect(encoder.config).toMatchObject({ codec: expect.stringMatching(/^vp09\./), width: 2 });
    expect(encoder.waiting.map(({ frame }) => frame.timestamp)).toEqual([0, 66_666, 133_333]);
    encoder.answer({ decoderConfig: { codec: 'vp09.00.20.08', codedWidth: 2, codedHeight: 2 } });
    const finalized = output.finalize();
    await vi.waitFor(() => {
      encoder.answerAll();
      expect(stops).toEqual(['watch']);
    });
    await finalized;
    expect(encoder.state).toBe('closed');
    const buffer = target.buffer;
    if (!buffer) throw new Error('no file');
    const input = new Input({ source: new BufferSource(buffer), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video track');
    const times: number[] = [];
    for await (const packet of new EncodedPacketSink(track).packets()) times.push(packet.timestamp);
    expect(times.map((time) => Math.round(time * 15))).toEqual([0, 1, 2]);
  });
});
