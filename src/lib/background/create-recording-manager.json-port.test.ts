/**
 * A tab's Port that carries JSON only (Chrome's): the bridge writes a chunk's bytes as text, and
 * the manager reads every message through the decoder it is given before it parses it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodePortMessage } from '@/lib/messaging/decode-port-message';
import { encodePortMessage } from '@/lib/messaging/encode-port-message';
import { getDefaultSettings } from '@/lib/settings/get-default-settings';
import { openChunkStore } from '@/lib/storage/open-chunk-store';
import { openEventStore } from '@/lib/storage/open-event-store';
import { createFakePort } from '@/test/fakes/create-fake-port';
import { createRecordingManager } from './create-recording-manager';

const RECORDING_ID = '4f3c6d2a-9d7c-4a4e-9f1e-0c1b2a3d4e5f';
const store = openChunkStore('manager-json-port');
const events = openEventStore('manager-json-port-events');

afterEach(async () => {
  await store.deleteRecording(RECORDING_ID);
});

describe('createRecordingManager on a JSON-only Port', () => {
  it('reads each message through its decoder, and stores a chunk that came as bytes', async () => {
    const manager = createRecordingManager({
      store,
      events,
      loadSettings: async () => getDefaultSettings(),
      finalize: async () => undefined,
      onSnapshotsChanged: () => undefined,
      setTimeout: () => 0,
      warn: () => undefined,
      decode: decodePortMessage,
    });
    const port = createFakePort('zen-recorder:tab', { tabId: 1 });
    manager.handlePort(port);

    const chunk = {
      recordingId: RECORDING_ID,
      seq: 0,
      bytes: new Uint8Array([7, 8, 9]),
      timestampMs: 0,
    };
    port.receive(encodePortMessage({ type: 'chunk', chunk }));
    await vi.waitFor(() =>
      expect(port.posted).toContainEqual({ type: 'ack', recordingId: RECORDING_ID, seq: 0 }),
    );
    const [stored] = await store.getChunks(RECORDING_ID);

    expect(stored?.byteLength).toBe(3);
    expect(new Uint8Array((await stored?.blob.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([7, 8, 9]),
    );
  });
});
