/**
 * `createPageSession` and the user's microphone mute. The recording follows a clone of the page's
 * microphone, which is silent while the page shows the microphone muted, whichever says so: the
 * track itself, or the service's own button for a service that mutes a track the page never hands
 * over (Teams, and Meet in Chrome, which sends a processed copy and mutes that).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeMeetingProvider } from '@/test/fakes/create-fake-meeting-provider';
import { setupPageSession as setup } from '@/test/page-session-harness';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('createPageSession, the microphone mute', () => {
  it('silences the recorded microphone while the page shows it muted', async () => {
    const { provider, page } = createFakeMeetingProvider();
    page.micMuted = true;
    const { win, session, micTrack, flush, join, remote } = setup({ provider });
    session.start();
    remote(await join());
    await win.navigator.mediaDevices.getUserMedia({ audio: true });
    await flush();
    expect(micTrack.enabled).toBe(true);
    expect(micTrack.clones.at(-1)?.enabled).toBe(false);
    page.micMuted = false;
    await vi.advanceTimersByTimeAsync(250);
    expect(micTrack.clones.at(-1)?.enabled).toBe(true);
  });

  it('follows the microphone track alone for a provider that reads no mute from the page', async () => {
    const { provider } = createFakeMeetingProvider({ remoteParticipants: 1 });
    const { readMicMuted: _pageMute, ...trackOnly } = provider;
    const { win, session, micTrack, flush, join, remote } = setup({ provider: trackOnly });
    session.start();
    remote(await join());
    await win.navigator.mediaDevices.getUserMedia({ audio: true });
    await flush();
    expect(micTrack.clones.at(-1)?.enabled).toBe(true);
    micTrack.enabled = false;
    await vi.advanceTimersByTimeAsync(250);
    expect(micTrack.clones.at(-1)?.enabled).toBe(false);
  });
});
