import type { EncodedPacket } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import { createFakeVideoEncoders, type FakeFrame } from '@/test/fakes/create-fake-video-encoders';
import { openBrowserVideoEncoder } from './open-browser-video-encoder';

const CONFIG: VideoEncoderConfig = { codec: 'vp8', width: 2, height: 2, bitrate: 1_000_000 };

const frameAt = (timestamp: number): FakeFrame => ({
  timestamp,
  closed: false,
  close: () => undefined,
});

function setup() {
  const encoders = createFakeVideoEncoders();
  const packets: { packet: EncodedPacket; meta: EncodedVideoChunkMetadata | undefined }[] = [];
  const errors: unknown[] = [];
  let dequeues = 0;
  const opened = openBrowserVideoEncoder<FakeFrame>({
    config: CONFIG,
    createEncoder: (callbacks) => encoders.create(callbacks),
    onPacket: (packet, meta) => packets.push({ packet, meta }),
    onError: (error) => errors.push(error),
    onDequeue: () => {
      dequeues += 1;
    },
  });
  const fake = encoders.made[0];
  if (!fake) throw new Error('no encoder made');
  return { opened, fake, packets, errors, dequeues: () => dequeues };
}

describe('openBrowserVideoEncoder', () => {
  it("configures the browser's encoder and hands its chunks on as packets in seconds", () => {
    const { opened, fake, packets, dequeues } = setup();
    expect(fake.config).toEqual(CONFIG);
    opened.encoder.encode(frameAt(2_000_000), { keyFrame: true });
    const meta: EncodedVideoChunkMetadata = { decoderConfig: { codec: 'vp8' } };
    fake.answer(meta);
    expect(packets.map(({ packet }) => [packet.type, packet.timestamp, packet.byteLength])).toEqual(
      [['key', 2, 3]],
    );
    expect(packets[0]?.packet.duration).toBeCloseTo(0.066667, 6);
    expect(packets[0]?.meta).toBe(meta);
    expect(dequeues()).toBe(1);
    expect(opened.handedOut()).toBe(1);
  });

  it('gives a chunk without a duration a duration of 0', () => {
    const { fake, packets } = setup();
    fake.answerStray(5_000_000);
    expect(packets.map(({ packet }) => [packet.timestamp, packet.duration])).toEqual([[5, 0]]);
  });

  it('settles a flush once the encoder handed every frame out', async () => {
    const { opened, fake, packets } = setup();
    opened.encoder.encode(frameAt(0), {});
    const flushed = opened.flush();
    fake.answerAll();
    await flushed;
    expect(packets).toHaveLength(1);
  });

  it('reports what the encoder reports, a flush it fails included, and settles that flush', async () => {
    const { opened, fake, errors } = setup();
    const flushed = opened.flush();
    const refused = new Error('flush refused');
    fake.failFlushes(refused);
    await flushed;
    const failure = new DOMException('Encoding failed', 'EncodingError');
    fake.fail(failure);
    expect(errors).toEqual([refused, failure]);
  });

  it('drops whatever a retired encoder still hands out or reports', async () => {
    const { opened, fake, packets, errors, dequeues } = setup();
    opened.encoder.encode(frameAt(0), {});
    const flushed = opened.flush();
    opened.retire();
    fake.answer();
    fake.failFlushes(new DOMException('Aborted', 'AbortError'));
    await flushed;
    fake.fail(new Error('late'));
    expect(packets).toEqual([]);
    expect(errors).toEqual([]);
    expect(dequeues()).toBe(0);
    expect(opened.handedOut()).toBe(0);
    expect(fake.state).toBe('closed');
  });

  it('leaves an encoder the browser closed as it is when retired', () => {
    const { opened, fake } = setup();
    fake.fail(new DOMException('Codec reclaimed due to inactivity.', 'QuotaExceededError'));
    opened.retire();
    expect(fake.state).toBe('closed');
  });
});
