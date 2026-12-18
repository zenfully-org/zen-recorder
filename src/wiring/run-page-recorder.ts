/**
 * MAIN-world wiring shared by every provider's `*-hook.content.ts`: runs inside the meeting
 * page's own JS realm at document_start, before the page's bundle, so the provider's capture hooks
 * can patch the media APIs. This is where the recording happens. It has NO access to `browser.*`
 * APIs; it talks to the bridge (`runBridge`) via `window.postMessage`. Covered by the e2e run.
 */
import { installDisplayMediaHook } from '@/lib/capture/install-display-media-hook';
import { installDisplayMediaStub } from '@/lib/capture/install-display-media-stub';
import { getAddOnId } from '@/lib/get-add-on-id';
import { audioTapWorklet } from '@/lib/page/audio-tap-worklet';
import { claimPageSession } from '@/lib/page/claim-page-session';
import { MAX_PENDING_BYTES } from '@/lib/page/create-chunk-sender';
import { createPageMessenger } from '@/lib/page/create-page-messenger';
import { createPageSession } from '@/lib/page/create-page-session';
import { createVideoRecorder } from '@/lib/page/create-video-recorder';
import { receiveTapModule } from '@/lib/page/receive-tap-module';
import { getPlatform } from '@/lib/platform/get-platform';
import { getProviderCatalog } from '@/lib/providers/get-provider-catalog';
import { ownsPage } from '@/lib/providers/owns-page';
import { toMeetingLocation } from '@/lib/providers/to-meeting-location';
import type { MeetingProvider, ProviderDescriptor } from '@/lib/providers/types';
import { exposePageSession } from '@/wiring/expose-page-session';
import { playTone } from '@/wiring/play-tone';
import { registerWatchedVideoEncoder } from '@/wiring/register-watched-video-encoder';

export interface PageRecorderOptions {
  descriptor: ProviderDescriptor;
  createProvider: () => MeetingProvider;
  /** Which frames record. Default: the top frame only. */
  shouldRun?: (win: Window) => boolean;
}

const isTopFrame = (win: Window): boolean => win === win.top;

export function runPageRecorder(options: PageRecorderOptions): void {
  const { descriptor } = options;
  if (!(options.shouldRun ?? isTopFrame)(window)) return;
  if (!ownsPage(descriptor, window.location, getProviderCatalog())) return;
  /** Test builds lower it, so a run fills a recording's backlog in seconds. */
  let backlogLimitBytes = MAX_PENDING_BYTES;
  const provider = options.createProvider();
  const readLocation = () => toMeetingLocation(window.location, descriptor);
  // An extension reload injects this script again while the previous session (and its hooks,
  // mixer and encoder) keeps running: leave it alone instead of recording twice.
  const platform = getPlatform(import.meta.env.BROWSER);
  const session = claimPageSession(window, () => {
    // A content script declared for document_start finds the page still loading. Past that, the
    // browser put this one into a page already open (an install, an enable, site access granted
    // later), and the page's microphone and call were opened before the hooks below.
    const startedLate = window.document.readyState !== 'loading';
    // Before every hook the session installs, so they wrap it as they would the browser's own.
    if (import.meta.env.WXT_E2E === '1') {
      installDisplayMediaStub({
        mediaDevices: window.navigator.mediaDevices,
        userActivation: window.navigator.userActivation,
        createCanvas: () => window.document.createElement('canvas'),
        setInterval: (handler, ms) => window.setInterval(handler, ms),
        clearInterval: (id) => window.clearInterval(id),
        // A shared tab's sound: a 660 Hz tone, apart from the fake microphone's and the call's.
        createSound: platform.shareSound ? () => playTone(window, 660) : null,
      });
    }
    // Both now, at document_start, before any script of the page: the bridge offers the worklet
    // file's URL only then, and a page that replaces `addModule` later never sees what it loads.
    const moduleFile = receiveTapModule(
      window,
      getAddOnId(),
      audioTapWorklet().file,
      platform.extensionScheme,
    );
    const addModule =
      typeof window.AudioWorklet === 'function' ? window.AudioWorklet.prototype.addModule : null;
    // The video track's encoder: the page's own, which replaces a browser encoder that stops
    // answering (Chrome's, once its GPU process crashed).
    const claimVideoEncoder = registerWatchedVideoEncoder(window);
    const tap = {
      moduleFile,
      processorTime: platform.processorTime,
      ...(addModule
        ? {
            addModule: (worklet: AudioWorklet, url: string) =>
              Reflect.apply(addModule, worklet, [url]),
          }
        : {}),
    };
    return createPageSession({
      win: window,
      messenger: createPageMessenger(window),
      provider,
      readLocation,
      // After the test builds' stand-in screen, which it then wraps like the browser's own.
      installDisplayMediaHook: (onScreen, onAudio) =>
        installDisplayMediaHook(window.navigator.mediaDevices, onScreen, onAudio)?.uninstall ??
        null,
      backlogLimitBytes: () => backlogLimitBytes,
      // A bridge that posts on a JSON-only Port takes bytes it can write at once, even in pagehide.
      chunkPayload: platform.portMessages === 'json' ? 'bytes' : 'blob',
      ...(platform.remoteAudioNeedsElement
        ? { createSink: () => window.document.createElement('audio') }
        : {}),
      ...(platform.canvasColour ? { canvasColour: platform.canvasColour } : {}),
      audioOutput: platform.audioOutput,
      createVideoRecorder: (input) =>
        createVideoRecorder({
          win: window,
          ...input,
          tap,
          wakeOnAudioClock: platform.throttlesHiddenTimers,
          claimVideoEncoder,
        }),
      startedLate,
    });
  });
  if (!session) return;
  session.start();
  if (import.meta.env.WXT_E2E === '1') {
    exposePageSession(window, session, {
      readPresence: () =>
        provider.readPresence({ location: readLocation(), document: window.document }),
      setBacklogLimit: (bytes) => {
        backlogLimitBytes = bytes;
      },
    });
  }
}
