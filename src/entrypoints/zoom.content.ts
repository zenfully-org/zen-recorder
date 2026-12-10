/**
 * ISOLATED-world content script for Zoom's web client: the bridge between the page recorder and the
 * background, plus the REC overlay. All logic is in the shared `runBridge`. Like the recorder, it
 * is injected in every frame, and runs in the one `isZoomRecordingFrame` picks.
 */
// Before any other import: zod must be in its interpreted mode before a schema is built.
import '@/wiring/configure-zod';
import { defineContentScript } from '#imports';
import { toMeetingLocation } from '@/lib/providers/to-meeting-location';
import { getZoomDescriptor } from '@/lib/providers/zoom/get-zoom-descriptor';
import { isZoomRecordingFrame } from '@/lib/providers/zoom/is-zoom-recording-frame';
import { runBridge } from '@/wiring/run-bridge';

export default defineContentScript({
  matches: getZoomDescriptor().origins,
  runAt: 'document_start',
  allFrames: true,
  main: (ctx) =>
    runBridge(ctx, {
      descriptor: getZoomDescriptor(),
      shouldRun: (win) =>
        isZoomRecordingFrame(toMeetingLocation(win.location, getZoomDescriptor()), win === win.top),
    }),
});
