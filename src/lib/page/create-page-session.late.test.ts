/**
 * `createPageSession` started after its page had loaded: the add-on installed or enabled on a tab
 * already open, or allowed there by the browser's site access later. The page opened its
 * microphone and its call before the recorder's hooks were there, so a recording would hold the
 * video and digital silence, and the call's end would go unnoticed. Nothing records, and the page
 * says why: once in Diagnostics, and in its snapshot while it names a meeting, which the status
 * card, the popup and the toolbar show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePageConfig } from '@/lib/protocol/parse-page-config';
import { createFakeMeetingProvider } from '@/test/fakes/create-fake-meeting-provider';
import { setupPageSession as setup } from '@/test/page-session-harness';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  vi.useRealTimers();
});

const LINE = /started after this page loaded/;

describe('createPageSession, started after its page loaded', () => {
  it.each([
    { startedLate: true, state: 'idle', reloadNeeded: true, lines: 1 },
    { startedLate: false, state: 'recording', reloadNeeded: false, lines: 0 },
  ])(
    'started late $startedLate, in a call with someone: $state, reload needed $reloadNeeded',
    async ({ startedLate, state, reloadNeeded, lines }) => {
      const { session, logs, snapshots, sent, startInCall, fromBridge } = setup({ startedLate });
      await startInCall();
      await fromBridge('bridge:configure', parsePageConfig({ bridgeId: 'b1' }));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(session.getSnapshot()).toMatchObject({ state });
      expect(snapshots.at(-1)?.reloadNeeded === true).toBe(reloadNeeded);
      expect(sent.some((m) => m.type === 'started')).toBe(!startedLate);
      expect(logs.filter((line) => LINE.test(line))).toHaveLength(lines);
    },
  );

  // The browser can put the recorder into the page before the bridge, and a line sent then is
  // lost: the recorder says it to each bridge that configures it, once.
  it('says it in Diagnostics as a warning that names the reload, once to each bridge', async () => {
    const { logs, session, fromBridge } = setup({ startedLate: true });
    const said = () => logs.filter((line) => LINE.test(line));
    session.start();
    expect(said()).toEqual([]);
    await fromBridge('bridge:configure', parsePageConfig({ bridgeId: 'first' }));
    await fromBridge(
      'bridge:configure',
      parsePageConfig({ bridgeId: 'first', meetingNotes: 'off' }),
    );
    expect(said()).toEqual([
      expect.stringMatching(/^warn: .* reload the tab to record its calls$/),
    ]);
    await fromBridge('bridge:configure', parsePageConfig({ bridgeId: 'second' }));
    expect(said()).toHaveLength(2);
  });

  it('refuses Record, and says why', async () => {
    const { session, sent, logs, startInCall, fromBridge } = setup({ startedLate: true });
    await startInCall();
    await fromBridge('bridge:command', { command: 'start' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent.filter((m) => m.type === 'started')).toEqual([]);
    expect(session.getSnapshot()).toMatchObject({ state: 'idle', recordingId: null });
    expect(logs.filter((line) => line.startsWith('info: Record refused'))).toEqual([
      'info: Record refused: Zen Recorder started after this page loaded; reload the tab to record',
    ]);
  });

  // A landing page the add-on came to says nothing until the person opens a meeting from it.
  it('says the reload only while the page names a meeting', async () => {
    const { provider, page } = createFakeMeetingProvider({ meetingId: null, admitted: false });
    const { snapshots, startInCall } = setup({ provider, startedLate: true });
    await startInCall();
    expect(snapshots.at(-1)).not.toHaveProperty('reloadNeeded');
    page.meeting = { ...page.meeting, meetingId: 'call-1', admitted: true };
    await vi.advanceTimersByTimeAsync(1_000);
    expect(snapshots.at(-1)).toMatchObject({ state: 'idle', reloadNeeded: true });
  });
});
