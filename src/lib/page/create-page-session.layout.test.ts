/**
 * `createPageSession` in a call the provider recognizes by its media alone: the page shows none of
 * the call screens the provider knows, as when the service redraws its UI (Teams moved its call
 * toolbar into the app's header in 2026-12, and nothing recorded until the provider knew it). The
 * call records like any other, and Diagnostics say once what the provider did not find.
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

const LINE = /in a call on a screen this version does not know \(no call toolbar\)/;

describe('createPageSession, a call on a screen the provider does not know', () => {
  it('records it, and says so once in Diagnostics', async () => {
    const { provider } = createFakeMeetingProvider({ unknownLayout: 'no call toolbar' });
    const { session, logs, startInCall } = setup({ provider });
    await startInCall();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(session.getSnapshot()).toMatchObject({ state: 'recording' });
    expect(logs.filter((line) => LINE.test(line))).toHaveLength(1);
  });

  it('says nothing on a screen the provider knows', async () => {
    const { provider } = createFakeMeetingProvider();
    const { logs, startInCall } = setup({ provider });
    await startInCall();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(logs.filter((line) => /does not know/.test(line))).toEqual([]);
  });
});

describe('createPageSession, a microphone button in a state the provider does not know', () => {
  it('says so once in Diagnostics while the call records', async () => {
    const { provider } = createFakeMeetingProvider({ unknownMicState: 'mic-live' });
    const { session, logs, startInCall } = setup({ provider });
    await startInCall();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(session.getSnapshot()).toMatchObject({ state: 'recording' });
    expect(
      logs.filter((line) =>
        /microphone button shows a state this version does not know/.test(line),
      ),
    ).toEqual([expect.stringMatching(/\(mic-live\): recording the microphone as if it were on$/)]);
  });
});
