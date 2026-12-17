import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeCanvas } from '@/test/fakes/create-fake-canvas';
import { createFakeMediaStreamTrack } from '@/test/fakes/create-fake-media-stream-track';
import { type DisplayMediaStubDeps, installDisplayMediaStub } from './install-display-media-stub';

function setup(withSound = false, mediaDevices: DisplayMediaStubDeps['mediaDevices'] = {}) {
  const fake = createFakeCanvas();
  const sound = createFakeMediaStreamTrack({ kind: 'audio', label: 'Tab audio' });
  const track = createFakeMediaStreamTrack({ kind: 'video', label: 'Screen' });
  const captureStream = vi.fn((_fps: number) => new MediaStream([track]));
  Object.defineProperty(fake.canvas, 'captureStream', { value: captureStream });
  const userActivation = { isActive: true };
  const deps: DisplayMediaStubDeps = {
    mediaDevices,
    userActivation,
    createCanvas: () => fake.canvas,
    setInterval: (handler, ms) => Number(setInterval(handler, ms)),
    clearInterval: (id) => clearInterval(id),
    createSound: withSound ? () => sound : null,
  };
  installDisplayMediaStub(deps);
  const share = async (options: DisplayMediaStreamOptions = { video: true }) => {
    const stream = await mediaDevices.getDisplayMedia?.(options);
    if (!stream) throw new Error('the stub was not installed');
    return stream;
  };
  return { fake, track, sound, captureStream, userActivation, share };
}

describe('installDisplayMediaStub', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shares a moving picture the page draws, at the size of a small screen', async () => {
    const { fake, track, captureStream, share } = setup();
    const stream = await share();
    expect(stream.getVideoTracks()).toEqual([track]);
    expect([fake.canvas.width, fake.canvas.height]).toEqual([640, 360]);
    expect(captureStream).toHaveBeenCalledWith(10);
    const painted = fake.ctx.ops.length;
    expect(painted).toBeGreaterThan(0);
    vi.advanceTimersByTime(300);
    expect(fake.ctx.ops.length).toBeGreaterThan(painted);
    const moved = fake.ctx.ops.filter((op) => op.op === 'fillRect').map((op) => op.args[0]);
    expect(new Set(moved).size).toBeGreaterThan(1);
  });

  it('stops drawing once the share is stopped', async () => {
    const { fake, track, share } = setup();
    await share();
    track.stop();
    vi.advanceTimersByTime(100);
    const painted = fake.ctx.ops.length;
    vi.advanceTimersByTime(1_000);
    expect(fake.ctx.ops).toHaveLength(painted);
  });

  // Chrome shares a tab's sound ("Also share tab audio") when the page asks for audio.
  it('shares a tab with its sound where the browser shares sound and the page asks for it', async () => {
    const { track, sound, share } = setup(true);
    const stream = await share({ video: true, audio: true });
    expect(stream.getAudioTracks()).toEqual([sound]);
    expect(track.getSettings()).toMatchObject({ displaySurface: 'browser' });
    track.stop();
    vi.advanceTimersByTime(200);
    expect(sound.readyState).toBe('ended');
  });

  it.each([
    { case: 'the page asks for no sound', withSound: true, audio: false },
    { case: 'the browser shares no sound (Firefox)', withSound: false, audio: true },
  ])('shares no sound when $case', async ({ withSound, audio }) => {
    const { share } = setup(withSound);
    const stream = await share({ video: true, audio });
    expect(stream.getAudioTracks()).toEqual([]);
  });

  it("stands in where the browser keeps getDisplayMedia, so the page's later patch of the prototype runs", async () => {
    const browserShare = async (): Promise<MediaStream> => {
      throw new DOMException('no screen', 'NotFoundError');
    };
    const prototype: DisplayMediaStubDeps['mediaDevices'] = { getDisplayMedia: browserShare };
    const mediaDevices: DisplayMediaStubDeps['mediaDevices'] = Object.create(prototype);
    const { track, share } = setup(false, mediaDevices);
    expect(Object.hasOwn(mediaDevices, 'getDisplayMedia')).toBe(false);
    expect(prototype.getDisplayMedia).not.toBe(browserShare);
    expect((await share()).getVideoTracks()).toEqual([track]);
  });

  it('refuses a share no click started, as Firefox does', async () => {
    const { userActivation, captureStream, share } = setup();
    userActivation.isActive = false;
    await expect(share()).rejects.toMatchObject({ name: 'InvalidStateError' });
    expect(captureStream).not.toHaveBeenCalled();
  });

  it('refuses a share it cannot draw', async () => {
    const { fake, share } = setup();
    fake.contextUnavailable = true;
    await expect(share()).rejects.toMatchObject({ name: 'NotSupportedError' });
  });
});
