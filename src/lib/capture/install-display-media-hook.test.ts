import { describe, expect, it, vi } from 'vitest';
import { installDisplayMediaHook } from './install-display-media-hook';

/** A track as a stream hands it out: what the hook reads of it is all it has. */
const track = (kind: 'audio' | 'video', displaySurface?: string) => ({
  kind,
  readyState: 'live',
  getSettings: () => (displaySurface === undefined ? {} : { displaySurface }),
});
type Track = ReturnType<typeof track>;

/** A stream of `tracks`, as `getDisplayMedia` resolves with one. */
const stream = (...tracks: Track[]) => ({
  getVideoTracks: () => tracks.filter((one) => one.kind === 'video'),
  getAudioTracks: () => tracks.filter((one) => one.kind === 'audio'),
});

function setup(answer: (options?: object) => Promise<ReturnType<typeof stream>>) {
  const getDisplayMedia = vi.fn(answer);
  const mediaDevices = { getDisplayMedia };
  const seen: Track[] = [];
  const heard: { audio: Track; surface: string | undefined }[] = [];
  const hook = installDisplayMediaHook(
    mediaDevices,
    (shared) => seen.push(shared),
    (audio, surface) => heard.push({ audio, surface }),
  );
  return { getDisplayMedia, mediaDevices, seen, heard, hook };
}

describe('installDisplayMediaHook', () => {
  it("reports the screen a share started with, once the browser gave it, and hands the page the browser's answer", async () => {
    const screen = track('video');
    const shared = stream(screen, track('audio'));
    const { getDisplayMedia, mediaDevices, seen } = setup(async () => shared);
    const answer = mediaDevices.getDisplayMedia({ video: true });
    expect(seen).toEqual([]);
    await expect(answer).resolves.toBe(shared);
    expect(seen).toEqual([screen]);
    expect(getDisplayMedia).toHaveBeenCalledWith({ video: true });
  });

  // Chrome shares a tab's sound ("Also share tab audio") and a screen's (system audio) with the
  // picture; what the sound holds depends on what was shared, which the picture's settings say.
  it.each([
    { shared: 'a tab', surface: 'browser' },
    { shared: 'a screen', surface: 'monitor' },
    { shared: 'a stream whose picture names no surface', surface: undefined },
  ])("reports the sound of $shared with the share's surface", async ({ surface }) => {
    const sound = track('audio');
    const { mediaDevices, heard } = setup(async () => stream(track('video', surface), sound));
    await mediaDevices.getDisplayMedia({ video: true, audio: true });
    expect(heard).toEqual([{ audio: sound, surface }]);
  });

  it('reports no sound of a share without any', async () => {
    const { mediaDevices, seen, heard } = setup(async () => stream(track('video', 'window')));
    await mediaDevices.getDisplayMedia({ video: true });
    expect(seen).toHaveLength(1);
    expect(heard).toEqual([]);
  });

  it('calls the browser on the object the page called it on', async () => {
    let self: unknown;
    const mediaDevices = {
      async getDisplayMedia(this: unknown) {
        self = this;
        return stream();
      },
    };
    installDisplayMediaHook(
      mediaDevices,
      () => undefined,
      () => undefined,
    );
    await mediaDevices.getDisplayMedia();
    expect(self).toBe(mediaDevices);
  });

  it('reports nothing of a share the browser refused, and the page still sees the refusal', async () => {
    const { mediaDevices, seen } = setup(() => Promise.reject(new Error('NotAllowedError')));
    await expect(mediaDevices.getDisplayMedia()).rejects.toThrow('NotAllowedError');
    expect(seen).toEqual([]);
  });

  // A page that checks the function it calls finds the browser's, as far as it can look.
  it('looks like the function it wraps', () => {
    const { getDisplayMedia, mediaDevices } = setup(async () => stream());
    expect(mediaDevices.getDisplayMedia).not.toBe(getDisplayMedia);
    expect(mediaDevices.getDisplayMedia.name).toBe(getDisplayMedia.name);
    expect(mediaDevices.getDisplayMedia).toHaveLength(getDisplayMedia.length);
    expect(mediaDevices.getDisplayMedia).toBeInstanceOf(Function);
    expect(Function.prototype.toString.call(mediaDevices.getDisplayMedia)).toContain('native code');
  });

  it('puts the original back on uninstall, unless the page replaced it meanwhile', () => {
    const { getDisplayMedia, mediaDevices, hook } = setup(async () => stream());
    hook?.uninstall();
    expect(mediaDevices.getDisplayMedia).toBe(getDisplayMedia);

    const again = installDisplayMediaHook(
      mediaDevices,
      () => undefined,
      () => undefined,
    );
    const replaced = vi.fn(async () => stream());
    mediaDevices.getDisplayMedia = replaced;
    again?.uninstall();
    expect(mediaDevices.getDisplayMedia).toBe(replaced);
  });

  it('installs nothing where the page cannot share a screen', () => {
    expect(
      installDisplayMediaHook(
        {},
        () => undefined,
        () => undefined,
      ),
    ).toBeNull();
    expect(
      installDisplayMediaHook(
        undefined,
        () => undefined,
        () => undefined,
      ),
    ).toBeNull();
  });
});
