import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MicMirror } from '@/lib/page/create-mic-mirror';
import {
  createFakeMediaStreamTrack,
  type FakeMediaStreamTrack,
} from '@/test/fakes/create-fake-media-stream-track';
import { attachMicMirror } from './attach-mic-mirror';

/** A recording's microphone and what its mixer was given. */
function recording() {
  const mixed: MediaStreamTrack[] = [];
  const state: { micMirror: MicMirror | null; mixer: { addTrack(track: MediaStreamTrack): void } } =
    { micMirror: null, mixer: { addTrack: (track) => mixed.push(track) } };
  return { state, mixed };
}

/** The page's window, as far as the mirror needs it: its timers and its document. */
const win = {
  setInterval: (handler: () => void, ms: number) => window.setInterval(handler, ms),
  clearInterval: (id: number) => window.clearInterval(id),
  document,
};

describe('attachMicMirror', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('records a clone of the microphone, in place of the one recorded before', () => {
    const { state, mixed } = recording();
    const first: FakeMediaStreamTrack = createFakeMediaStreamTrack({ label: 'USB mic' });
    attachMicMirror(state, first, { win, onChange: () => undefined });
    const firstClone = first.clones[0];
    expect(mixed).toEqual([firstClone]);
    expect(state.micMirror?.label).toBe('USB mic');

    const second = createFakeMediaStreamTrack({ label: 'Headset' });
    attachMicMirror(state, second, { win, onChange: () => undefined });
    expect(firstClone?.readyState).toBe('ended');
    expect(mixed).toEqual([firstClone, second.clones[0]]);
    expect(state.micMirror?.label).toBe('Headset');
  });

  it('forgets the microphone once its track ended', () => {
    const { state } = recording();
    const track = createFakeMediaStreamTrack();
    attachMicMirror(state, track, { win, onChange: () => undefined });
    track.end();
    expect(state.micMirror).toBeNull();
  });

  // Teams and Meet in Chrome mute a track the hook never sees: their page says it.
  it('follows the mute the provider reads from the page, and says when it flips', () => {
    const { state } = recording();
    let muted = false;
    let changes = 0;
    attachMicMirror(state, createFakeMediaStreamTrack(), {
      win,
      readMicMuted: (page) => (page === document ? muted : null),
      onChange: () => {
        changes += 1;
      },
    });
    expect(state.micMirror?.clone.enabled).toBe(true);
    muted = true;
    vi.advanceTimersByTime(1_000);
    expect(state.micMirror?.clone.enabled).toBe(false);
    expect(changes).toBe(1);
  });
});
