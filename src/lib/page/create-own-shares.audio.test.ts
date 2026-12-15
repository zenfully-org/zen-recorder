import { describe, expect, it } from 'vitest';
import {
  createFakeMediaStreamTrack,
  type FakeMediaStreamTrack,
} from '@/test/fakes/create-fake-media-stream-track';
import { createOwnShares } from './create-own-shares';

/** A share's sound, as Chrome hands it to the page: its settings say what it keeps out. */
function sound(restrictOwnAudio?: boolean) {
  const track = createFakeMediaStreamTrack({ kind: 'audio', label: 'shared audio' });
  const settings = restrictOwnAudio === undefined ? {} : { restrictOwnAudio };
  return Object.assign(track, { getSettings: () => settings });
}

/** A page whose shares the test starts with their sound, and what the recording was given. */
function setup() {
  let onAudio: ((track: FakeMediaStreamTrack, surface: string | undefined) => void) | null = null;
  const mixed: FakeMediaStreamTrack[] = [];
  const lines: string[] = [];
  let recording: { addTrack(track: FakeMediaStreamTrack): void } | undefined;
  const shares = createOwnShares<FakeMediaStreamTrack>(
    (_onScreen, report) => {
      onAudio = report;
      return () => undefined;
    },
    () => undefined,
    { mixer: () => recording, log: (level, message) => lines.push(`${level}: ${message}`) },
  );
  const record = () => {
    recording = { addTrack: (track) => mixed.push(track) };
  };
  const share = (surface: string | undefined, track = sound()) => {
    onAudio?.(track, surface);
    return track;
  };
  return { shares, share, record, mixed, lines };
}

describe('createOwnShares, the sound of a share', () => {
  it("adds a tab's sound to the running recording, and to every recording started while it lasts", () => {
    const { shares, share, record, mixed } = setup();
    record();
    const tab = share('browser');
    expect(mixed).toEqual([tab]);
    expect(shares.audioTracks()).toEqual([tab]);
    tab.end();
    expect(shares.audioTracks()).toEqual([]);
  });

  it('keeps the sound of a share made before Record for the recording to come', () => {
    const { shares, share, mixed } = setup();
    const tab = share('browser');
    expect(mixed).toEqual([]);
    expect(shares.audioTracks()).toEqual([tab]);
  });

  it("leaves out a screen's sound that holds the meeting's own, once per share, and says why", () => {
    const { shares, share, record, mixed, lines } = setup();
    record();
    share('monitor');
    expect(mixed).toEqual([]);
    expect(shares.audioTracks()).toEqual([]);
    expect(lines).toEqual([
      "warn: the shared screen's sound is left out of the recording: it holds this page's own sound, which the recording has already",
    ]);
  });

  it("names a window's sound as the window's", () => {
    const { share, lines } = setup();
    share('window');
    expect(lines).toEqual([
      "warn: the shared window's sound is left out of the recording: it holds this page's own sound, which the recording has already",
    ]);
  });

  it("takes a screen's sound the browser keeps the page's own out of", () => {
    const { shares, share, record, mixed } = setup();
    record();
    const screen = share('monitor', sound(true));
    expect(mixed).toEqual([screen]);
    expect(shares.audioTracks()).toEqual([screen]);
  });
});
