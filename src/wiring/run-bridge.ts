/**
 * ISOLATED-world wiring shared by every provider's `*.content.ts`: connects browser APIs and the
 * DOM to the (tested) bridge function. Covered by the e2e run.
 */
import { browser, type ContentScriptContext, createShadowRootUi } from '#imports';
import { connectToPage } from '@/lib/bridge/connect-to-page';
import { createBridge } from '@/lib/bridge/create-bridge';
import { offerTapModule } from '@/lib/bridge/offer-tap-module';
import { whenShown } from '@/lib/bridge/when-shown';
import { getAddOnId } from '@/lib/get-add-on-id';
import { createBridgePort } from '@/lib/messaging/create-bridge-port';
import { encodePortMessage } from '@/lib/messaging/encode-port-message';
import { audioTapWorklet } from '@/lib/page/audio-tap-worklet';
import { getPlatform, type Platform } from '@/lib/platform/get-platform';
import { getProviderCatalog } from '@/lib/providers/get-provider-catalog';
import { ownsPage } from '@/lib/providers/owns-page';
import type { ProviderDescriptor } from '@/lib/providers/types';
import { getSettingsItem } from '@/lib/settings/get-settings-item';
import { loadSettings } from '@/lib/settings/load-settings';
import { parseSettings } from '@/lib/settings/parse-settings';
import type { LifecycleCommand, ProviderId, Settings } from '@/lib/types';
import { guardOverlayKeys } from '@/lib/ui/guard-overlay-keys';
import { loadOverlayPosition } from '@/lib/ui/load-overlay-position';
import { mountOverlay, type OverlayHandle } from '@/lib/ui/mount-overlay';
import { saveOverlayPosition } from '@/lib/ui/save-overlay-position';
import { exposeStatusCard } from '@/wiring/expose-status-card';
import { installDebugBridge } from '@/wiring/install-debug-bridge';

export interface BridgeOptions {
  descriptor: ProviderDescriptor;
  /** Which frames get a bridge. Must agree with the page recorder. Default: the top frame only. */
  shouldRun?: (win: Window) => boolean;
}

const isTopFrame = (win: Window): boolean => win === win.top;
const PREFIX = '[zen-recorder]';
/** The status card's host element, which holds its shadow root. */
const CARD = 'zen-recorder-overlay';

/** What this browser's build does differently (`getPlatform`). */
const platform = getPlatform(import.meta.env.BROWSER);

/**
 * The bridge's Port to the background, on the window's timers. A Port that carries JSON only
 * (Chrome's) gets each message with its bytes written as text.
 */
const openBridgePort = (onMessage: Parameters<typeof createBridgePort>[0]['onMessage']) =>
  createBridgePort({
    connect: (info) => browser.runtime.connect(info),
    onMessage,
    ...(platform.portMessages === 'json' ? { encode: encodePortMessage } : {}),
    setTimeout: (handler, ms) => window.setTimeout(handler, ms),
    clearTimeout: (id) => window.clearTimeout(id),
    setInterval: (handler, ms) => window.setInterval(handler, ms),
    clearInterval: (id) => window.clearInterval(id),
    bridgeId: crypto.randomUUID(),
  });

/**
 * How the bridge hands the page its port: Chrome carries no port from this world to the page's in
 * a CustomEvent's detail, but a MessageEvent's ports, it does.
 */
const connectEventOf = (target: Platform) =>
  target.pagePortEvent === 'ports'
    ? {
        connectEvent: (type: string, port: MessagePort) =>
          new MessageEvent(type, { ports: [port], cancelable: true }),
      }
    : {};

/** Calls `listener` when the page comes back from the back/forward cache. */
const onPageRestored = (listener: () => void): (() => void) => {
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) listener();
  };
  window.addEventListener('pageshow', onPageShow);
  return () => window.removeEventListener('pageshow', onPageShow);
};

/**
 * The settings, as they change. The undo does nothing once Chrome invalidated this script's
 * context (an update, a reload): its storage API throws then, and the listener is gone with the
 * context anyway.
 */
function watchSettingsWhileValid(ctx: ContentScriptContext) {
  return (listener: (settings: Settings) => void): (() => void) => {
    const unwatch = getSettingsItem().watch((value) => listener(parseSettings(value)));
    return () => {
      if (ctx.isValid) unwatch();
    };
  };
}

export async function runBridge(ctx: ContentScriptContext, options: BridgeOptions): Promise<void> {
  if (!(options.shouldRun ?? isTopFrame)(window)) return;
  if (!ownsPage(options.descriptor, window.location, getProviderCatalog())) return;
  let ui: Awaited<ReturnType<typeof mountStatusCard>> | null = null;
  // Now, at document_start, before any script of the page: it hears the card's keys first.
  const stopGuardingKeys = guardOverlayKeys(window, CARD, () => ui?.mounted?.collapse());
  // Now too, for the same reason: the worklet's URL names the extension's per-install id.
  offerTapModule(
    window,
    getAddOnId(),
    new URL(audioTapWorklet().file, browser.runtime.getURL('/')).href,
  );
  const instance = Math.random().toString(36).slice(2, 8);
  // The instance id tells reloads apart in the console (the page session outlives them).
  console.info(
    PREFIX,
    `bridge ${instance} starting on ${options.descriptor.label} (${browser.runtime.getManifest().version})`,
  );
  /**
   * Test builds turn it off to make the tab die like a crashed one: no `pagehide` end, and no
   * handover from the page either.
   */
  let endOnPageHide = true;
  // A private port to the page's recorder, which hands it the port's other end; the window only
  // for a recorder of an earlier build. `wrappedJSObject` is the page's own view of the window.
  const page = connectToPage(window, {
    createChannel: () => new MessageChannel(),
    pageWindow: Reflect.get(window, 'wrappedJSObject'),
    ...connectEventOf(platform),
    // WXT reads `runtime.id`, which an old bridge's script loses when Chrome updates the extension.
    alive: () => ctx.isValid,
  });
  const { messenger } = page;
  const bridge = createBridge({
    bridgeId: instance,
    messenger: {
      ...messenger,
      onSync: (type, handler) =>
        messenger.onSync(type, (message) => {
          if (endOnPageHide) handler(message);
        }),
    },
    createPort: openBridgePort,
    whenShown: () => whenShown(document),
    loadSettings,
    watchSettings: watchSettingsWhileValid(ctx),
    onPageHide: (listener) => {
      const onPageHide = () => {
        if (endOnPageHide) listener();
      };
      window.addEventListener('pagehide', onPageHide);
      return () => window.removeEventListener('pagehide', onPageHide);
    },
    onPageRestored,
    mountOverlay: async (onCommand) => {
      const shadowUi = await mountStatusCard(ctx, options.descriptor.id, onCommand);
      ui = shadowUi;
      return shadowUi.mounted ?? null;
    },
    setInterval: (handler, ms) => ctx.setInterval(handler, ms),
    clearInterval: (id) => clearInterval(id),
    log: {
      info: (m) => console.info(PREFIX, `[${instance}]`, m),
      warn: (m) => console.warn(PREFIX, m),
      error: (m) => console.error(PREFIX, m),
    },
  });
  ctx.onInvalidated(() => {
    bridge.dispose();
    page.dispose();
    stopGuardingKeys();
    // Otherwise the reloaded extension mounts a second card next to the orphaned old one.
    ui?.remove();
  });
  if (import.meta.env.WXT_E2E === '1') {
    installDebugBridge(
      ctx.signal,
      new Map([
        [
          'bridge:no-pagehide-end',
          () => {
            endOnPageHide = false;
            return { endOnPageHide };
          },
        ],
      ]),
    );
  }
  await bridge.start();
}

/**
 * Mounts the status card once the page has a body, where the person left it on this service, and
 * remembers where they drag it next.
 */
async function mountStatusCard(
  ctx: ContentScriptContext,
  provider: ProviderId,
  onCommand: (command: LifecycleCommand) => void,
) {
  if (!document.body) {
    await new Promise<void>((resolve) =>
      document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
    );
  }
  // Firefox tears the previous content-script context down without running its cleanup when the
  // extension reloads, so a card from the previous load may still be in the DOM.
  for (const stale of document.querySelectorAll(CARD)) stale.remove();
  const warn = (what: string) => (error: unknown) =>
    console.warn(PREFIX, `could not ${what} where the status card was left: ${String(error)}`);
  const position = await loadOverlayPosition(provider).catch((error: unknown) => {
    warn('read')(error);
    return null;
  });
  const shadowUi = await createShadowRootUi<OverlayHandle>(ctx, {
    name: CARD,
    // Closed: the page's scripts share the DOM, and an open root would let them read what the
    // card says (recording or not, for how long, what failed). The bridge keeps the root itself.
    mode: 'closed',
    position: 'overlay',
    anchor: 'body',
    append: 'last',
    onMount: (_container, shadow) => {
      if (import.meta.env.WXT_E2E === '1') exposeStatusCard(window, shadow);
      return mountOverlay(shadow, {
        onCommand,
        position,
        onPositionChange: (next) =>
          void saveOverlayPosition(provider, next).catch(warn('remember')),
        // The area a fixed element is placed in: the window without its scrollbars.
        viewport: () => ({
          width: document.documentElement.clientWidth,
          height: document.documentElement.clientHeight,
        }),
        onViewportResize: (listener) => {
          window.addEventListener('resize', listener);
          return () => window.removeEventListener('resize', listener);
        },
      });
    },
    onRemove: (handle) => handle?.destroy(),
  });
  shadowUi.mount();
  return shadowUi;
}
