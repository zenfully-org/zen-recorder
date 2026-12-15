import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupPageSession as setup } from '@/test/page-session-harness';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createPageSession, the sound of the user's own share", () => {
  // Chrome's "Also share tab audio": the others hear the tab, so the recording takes it too.
  it('records the sound of a tab the user presents, in the running recording and the next one', async () => {
    const { session, audio, flush, fromBridge, inCall, shareWithSound } = setup();
    session.start();
    await inCall();
    expect(session.getSnapshot().state).toBe('recording');
    const { sound } = shareWithSound('browser');
    await flush();
    const mixing = () =>
      audio.sources.filter((source) => source.mediaStream?.getTracks().includes(sound)).length;
    expect(mixing()).toBe(1);

    await fromBridge('bridge:command', { command: 'stop' });
    await fromBridge('bridge:command', { command: 'start' });
    await flush();
    expect(session.getSnapshot().state).toBe('recording');
    expect(mixing()).toBe(2);
  });

  it("leaves out a screen's sound, which holds the meeting's own, and says so in Diagnostics", async () => {
    const { session, audio, flush, inCall, shareWithSound, logs } = setup();
    session.start();
    await inCall();
    const before = audio.sources.length;
    shareWithSound('monitor');
    await flush();
    expect(audio.sources).toHaveLength(before);
    expect(logs).toContain(
      "warn: the shared screen's sound is left out of the recording: it holds this page's own sound, which the recording has already",
    );
  });
});
