/**
 * MAIN-world content script for Zoom's web client: the recorder itself. All logic is in the shared
 * `runPageRecorder`; this file only says where it runs and with which provider. It is injected in
 * every frame: Zoom Events shows a session's meeting in a frame, and `isZoomRecordingFrame` picks
 * the one frame of a tab that records.
 */
// Before any other import: zod must be in its interpreted mode before a schema is built.
import '@/wiring/configure-zod';
import { defineContentScript } from '#imports';
import { toMeetingLocation } from '@/lib/providers/to-meeting-location';
import { createZoomProvider } from '@/lib/providers/zoom/create-zoom-provider';
import { getZoomDescriptor } from '@/lib/providers/zoom/get-zoom-descriptor';
import { isZoomRecordingFrame } from '@/lib/providers/zoom/is-zoom-recording-frame';
import { runPageRecorder } from '@/wiring/run-page-recorder';

export default defineContentScript({
  matches: getZoomDescriptor().origins,
  runAt: 'document_start',
  world: 'MAIN',
  allFrames: true,
  main() {
    runPageRecorder({
      descriptor: getZoomDescriptor(),
      createProvider: createZoomProvider,
      shouldRun: (win) =>
        isZoomRecordingFrame(toMeetingLocation(win.location, getZoomDescriptor()), win === win.top),
    });
  },
});
