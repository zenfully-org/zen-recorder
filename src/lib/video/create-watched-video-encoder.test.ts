import { type EncodedPacket, VideoSample } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import {
  createFakeVideoEncoders,
  type FakeFrame,
  type FakeVideoEncoder,
} from '@/test/fakes/create-fake-video-encoders';
import { createWatchedVideoEncoder } from './create-watched-video-encoder';

const CONFIG: VideoEncoderConfig = {
  codec: 'vp09.00.40.08',
  width: 2,
  height: 2,
  bitrate: 1_000_000,
  latencyMode: 'realtime',
};
const FRAME_S = 1 / 15;

/** A frame of the composite canvas at `seconds` into the file. */
const sampleAt = (seconds: number): VideoSample =>
  new VideoSample(new Uint8Array(16), {
    format: 'RGBX',
    codedWidth: 2,
    codedHeight: 2,
    timestamp: seconds,
    duration: FRAME_S,
  });

function setup() {
  const encoders = createFakeVideoEncoders();
  const frames: FakeFrame[] = [];
  const packets: { packet: EncodedPacket; meta: EncodedVideoChunkMetadata | undefined }[] = [];
  const errors: unknown[] = [];
  const lines: string[] = [];
  const watches: (() => void)[] = [];
  let watching = true;
  let frameError: unknown = null;
  let clock = 0;
  const watched = createWatchedVideoEncoder<FakeFrame>({
    config: CONFIG,
    createEncoder: (callbacks) => encoders.create(callbacks),
    toFrame: (sample) => {
      if (frameError !== null) throw frameError;
      const frame: FakeFrame = {
        timestamp: Math.round(sample.timestamp * 1e6),
        closed: false,
        close: () => {
          frame.closed = true;
        },
      };
      frames.push(frame);
      return frame;
    },
    onPacket: (packet, meta) => packets.push({ packet, meta }),
    onError: (error) => errors.push(error),
    every: (ms, handler) => {
      expect(ms).toBe(1_000);
      watches.push(handler);
      return () => {
        watching = false;
      };
    },
    now: () => clock,
    onLog: (line) => lines.push(line),
  });
  const encoder = (index: number): FakeVideoEncoder => {
    const made = encoders.made[index];
    if (!made) throw new Error(`no encoder ${index}`);
    return made;
  };
  return {
    watched,
    encoders,
    encoder,
    frames,
    packets,
    errors,
    lines,
    /** The watch's next `count` looks, `apartMs` apart (a second by default). */
    watch: (count: number, apartMs = 1_000) => {
      for (let i = 0; i < count; i += 1) {
        clock += apartMs;
        for (const handler of watches) handler();
      }
    },
    watching: () => watching,
    /** Every frame made from now on throws `error`. */
    breakFrames: (error: unknown) => {
      frameError = error;
    },
  };
}

/** Whether `promise` has settled once every queued callback ran. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  void promise.then(
    () => {
      done = true;
    },
    () => {
      done = true;
    },
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
}

describe('createWatchedVideoEncoder, while the encoder answers', () => {
  it("hands each frame to the browser's encoder and its chunk to the file, with the frame's times", async () => {
    const { watched, encoder, frames, packets } = setup();
    expect(encoder(0).config).toEqual(CONFIG);
    await watched.encode(sampleAt(2), { keyFrame: true });
    await watched.encode(sampleAt(2 + FRAME_S), { keyFrame: false });
    expect(encoder(0).waiting.map(({ options }) => options.keyFrame)).toEqual([true, false]);
    expect(frames.every((frame) => frame.closed)).toBe(true);
    const meta: EncodedVideoChunkMetadata = { decoderConfig: { codec: CONFIG.codec } };
    encoder(0).answer(meta);
    encoder(0).answer();
    expect(packets.map(({ packet }) => [packet.type, packet.timestamp, packet.byteLength])).toEqual(
      [
        ['key', 2, 3],
        ['delta', 2.066667, 3],
      ],
    );
    expect(packets[0]?.packet.duration).toBeCloseTo(FRAME_S, 6);
    expect(packets.map(({ meta: given }) => given)).toEqual([meta, undefined]);
  });

  it('waits while the encoder holds four frames, and goes on once it hands one out', async () => {
    const { watched, encoder } = setup();
    for (let i = 0; i < 3; i += 1) await watched.encode(sampleAt(i * FRAME_S), {});
    const fourth = watched.encode(sampleAt(3 * FRAME_S), {});
    expect(await settled(fourth)).toBe(false);
    encoder(0).answer();
    expect(await settled(fourth)).toBe(true);
  });

  it('settles a flush once the encoder has handed out every frame', async () => {
    const { watched, encoder, packets } = setup();
    await watched.encode(sampleAt(0), {});
    const flushed = watched.flush();
    expect(await settled(flushed)).toBe(false);
    encoder(0).answerAll();
    await flushed;
    expect(packets).toHaveLength(1);
  });
});

describe('createWatchedVideoEncoder, when the encoder stops answering', () => {
  it('replaces an encoder that holds frames and hands none out for three watches, in the same track', async () => {
    const { watched, encoder, encoders, packets, lines, watch } = setup();
    await watched.encode(sampleAt(0), { keyFrame: true });
    encoder(0).answer();
    watch(1);
    for (let i = 1; i < 4; i += 1) await watched.encode(sampleAt(i * FRAME_S), {});
    const waiting = watched.encode(sampleAt(4 * FRAME_S), {});
    const flushed = watched.flush();
    watch(2);
    expect(encoders.made).toHaveLength(1);
    watch(1);
    expect(encoders.made).toHaveLength(2);
    expect(encoder(0).state).toBe('closed');
    expect(encoder(1).config).toEqual(CONFIG);
    expect(await settled(waiting)).toBe(true);
    await flushed;
    expect(lines).toEqual([
      'the video encoder handed out no frame for 3 s while it held 4: went on with a new one',
    ]);
    // The frames the old encoder held are gone; the next one starts the new encoder's stream.
    await watched.encode(sampleAt(5 * FRAME_S), { keyFrame: false });
    await watched.encode(sampleAt(6 * FRAME_S), { keyFrame: false });
    expect(encoder(1).waiting.map(({ options }) => options.keyFrame)).toEqual([true, false]);
    encoder(1).answerAll();
    expect(packets.map(({ packet }) => packet.timestamp)).toEqual([0, 0.333333, 0.4]);
  });

  it('ignores what the replaced encoder hands out or reports after it was replaced', async () => {
    const { watched, encoder, packets, errors, watch } = setup();
    await watched.encode(sampleAt(0), {});
    const flushed = watched.flush();
    watch(3);
    encoder(0).answer();
    encoder(0).fail(new Error('late'));
    encoder(0).failFlushes(new DOMException('Aborted', 'AbortError'));
    await flushed;
    expect(packets).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('gives up on the fourth encoder that stops answering: the error goes out, and nothing waits on it', async () => {
    const { watched, encoder, encoders, errors, lines, watch, watching } = setup();
    for (let round = 0; round < 3; round += 1) {
      await watched.encode(sampleAt(round), {});
      watch(3);
    }
    expect(encoders.made).toHaveLength(4);
    for (let i = 0; i < 3; i += 1) await watched.encode(sampleAt(3 + i * FRAME_S), {});
    const waiting = watched.encode(sampleAt(4), {});
    const flushed = watched.flush();
    watch(3);
    expect(encoders.made).toHaveLength(4);
    expect(encoder(3).state).toBe('closed');
    expect(errors).toEqual([
      new Error('the video encoder stopped handing out frames 4 times; no new one'),
    ]);
    expect(lines).toHaveLength(3);
    expect(await settled(waiting)).toBe(true);
    encoder(3).failFlushes(new DOMException('Aborted', 'AbortError'));
    await flushed;
    expect(watching()).toBe(false);
    // Nothing more goes to an encoder, and nothing waits or rejects.
    await watched.encode(sampleAt(5), {});
    await watched.flush();
    expect(encoders.made).toHaveLength(4);
    expect(errors).toHaveLength(1);
    watched.close();
  });
});

describe('createWatchedVideoEncoder, on an error', () => {
  it("reports a flush the browser's encoder rejects, and settles it", async () => {
    const { watched, encoder, errors, watching } = setup();
    const flushed = watched.flush();
    const refused = new Error('flush refused');
    encoder(0).failFlushes(refused);
    await flushed;
    expect(errors).toEqual([refused]);
    expect(encoder(0).state).toBe('closed');
    expect(watching()).toBe(false);
  });

  it("reports the browser encoder's own error, and lets nothing wait on it", async () => {
    const { watched, encoder, encoders, errors, watching } = setup();
    for (let i = 0; i < 3; i += 1) await watched.encode(sampleAt(i * FRAME_S), {});
    const waiting = watched.encode(sampleAt(3 * FRAME_S), {});
    const failure = new DOMException('Encoding failed', 'EncodingError');
    encoder(0).fail(failure);
    expect(errors).toEqual([failure]);
    expect(await settled(waiting)).toBe(true);
    expect(watching()).toBe(false);
    encoder(0).fail(new Error('a second one'));
    await watched.encode(sampleAt(4 * FRAME_S), {});
    expect(errors).toEqual([failure]);
    expect(encoders.made).toHaveLength(1);
  });

  it('reports a frame that cannot be made, and closes the encoder', async () => {
    const { watched, encoder, errors, watching, breakFrames } = setup();
    const broken = new TypeError('the canvas has no size');
    breakFrames(broken);
    await watched.encode(sampleAt(0), {});
    expect(errors).toEqual([broken]);
    expect(encoder(0).state).toBe('closed');
    expect(watching()).toBe(false);
  });

  it('takes a new encoder at the next frame when the browser reclaimed the idle one, with no error', async () => {
    const { watched, encoder, encoders, errors, lines, packets, watch } = setup();
    await watched.encode(sampleAt(0), { keyFrame: true });
    encoder(0).answer();
    for (let i = 1; i < 4; i += 1) await watched.encode(sampleAt(i * FRAME_S), {});
    const waiting = watched.encode(sampleAt(4 * FRAME_S), {});
    encoder(0).fail(new DOMException('Codec reclaimed due to inactivity.', 'QuotaExceededError'));
    expect(await settled(waiting)).toBe(true);
    await watched.flush();
    watch(5);
    expect(encoders.made).toHaveLength(1);
    expect(lines).toEqual([
      'the browser reclaimed the idle video encoder: a new one takes the next frame',
    ]);
    await watched.encode(sampleAt(5 * FRAME_S), { keyFrame: false });
    expect(encoders.made).toHaveLength(2);
    expect(encoder(1).waiting.map(({ options }) => options.keyFrame)).toEqual([true]);
    encoder(1).answer();
    expect(packets.map(({ packet }) => packet.type)).toEqual(['key', 'key']);
    expect(errors).toEqual([]);
  });

  it.each([
    new DOMException('Quota exceeded', 'QuotaExceededError'),
    new Error('Codec reclaimed due to inactivity.'),
  ])('reports $name "$message" as a failure, not as a reclaimed codec', (error) => {
    const { encoder, errors, lines } = setup();
    encoder(0).fail(error);
    expect(errors).toEqual([error]);
    expect(lines).toEqual([]);
  });

  it('reports a new encoder that cannot be configured', async () => {
    const { watched, encoders, errors, watch } = setup();
    await watched.encode(sampleAt(0), {});
    const refused = new TypeError('unsupported');
    encoders.failNextConfigure = refused;
    watch(3);
    expect(errors).toEqual([refused]);
  });

  it('stops its watch and closes the encoder once, when closed', async () => {
    const { watched, encoder, watching } = setup();
    watched.close();
    expect(watching()).toBe(false);
    expect(encoder(0).state).toBe('closed');
    watched.close();
  });
});
