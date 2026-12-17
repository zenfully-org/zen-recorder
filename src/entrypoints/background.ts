/**
 * The background (Firefox: an MV3 event page; Chrome: a service worker): wires the browser APIs into
 * the (tested) background functions. What differs between the two comes from `getPlatform`.
 */

// Before any other import: zod must be in its interpreted mode before a schema is built.
import '@/wiring/configure-zod';
import { browser, defineBackground } from '#imports';
import { checkStorageHeadroom } from '@/lib/background/check-storage-headroom';
import { createDiagnosticsLog } from '@/lib/background/create-diagnostics-log';
import type { KeepAlive } from '@/lib/background/create-keep-alive';
import type { ObjectUrls } from '@/lib/background/create-offscreen-object-urls';
import { createRecordingManager } from '@/lib/background/create-recording-manager';
import { deleteStrayChunks } from '@/lib/background/delete-stray-chunks';
import { deleteStrayEvents } from '@/lib/background/delete-stray-events';
import { ensureRecoveryBy } from '@/lib/background/ensure-recovery-by';
import { finalizeRecording } from '@/lib/background/finalize-recording';
import { ABANDONED_AFTER_MS } from '@/lib/background/is-abandoned-recording';
import { recoverOrphans } from '@/lib/background/recover-orphans';
import { registerBackgroundHandlers } from '@/lib/background/register-background-handlers';
import { scheduleRecoveryPass } from '@/lib/background/schedule-recovery-pass';
import { updateBadge } from '@/lib/background/update-badge';
import { watchClosedTabs } from '@/lib/background/watch-closed-tabs';
import { createOpfsScratchFile } from '@/lib/finalize/create-opfs-scratch-file';
import { createSaveQueue } from '@/lib/finalize/create-save-queue';
import { pickFinalizeStrategy } from '@/lib/finalize/pick-finalize-strategy';
import { saveBlobToDownloads } from '@/lib/finalize/save-blob-to-downloads';
import { TAB_PORT_NAME } from '@/lib/messaging/create-background-port';
import { getExtensionMessaging } from '@/lib/messaging/get-extension-messaging';
import { getPlatform } from '@/lib/platform/get-platform';
import { getSettingsItem } from '@/lib/settings/get-settings-item';
import { loadSettings } from '@/lib/settings/load-settings';
import { parseSettings } from '@/lib/settings/parse-settings';
import { saveSettings } from '@/lib/settings/save-settings';
import { openChunkStore } from '@/lib/storage/open-chunk-store';
import { openEventStore } from '@/lib/storage/open-event-store';
import { createBackgroundNotes } from '@/wiring/create-background-notes';
import { createBackgroundPlatform } from '@/wiring/create-background-platform';
import { createBackgroundTestBuild } from '@/wiring/create-background-test-build';
import { listenForShortcut } from '@/wiring/listen-for-shortcut';
import { loadRemux } from '@/wiring/load-remux';
import { TEST_BUILD_TIMINGS } from '@/wiring/test-build-timings';

/** What differs between the browsers, read once (`getPlatform`). */
const PLATFORM = getPlatform(import.meta.env.BROWSER);
const RECOVERY_ALARM = 'zen-recorder:recovery';
/** From a start to the recovery pass: the open meeting tabs claim their recordings again first. */
const RECOVERY_DELAY_MS = 30_000;
/**
 * A test build waits less for the recovery pass and for a recording to count as abandoned, so the
 * end-to-end run spends seconds on them. The bundler replaces the condition with a constant.
 */
const timings =
  import.meta.env.WXT_E2E === '1'
    ? TEST_BUILD_TIMINGS
    : { recoveryDelayMs: RECOVERY_DELAY_MS, abandonedAfterMs: ABANDONED_AFTER_MS };
/** The recovery pass, a while after a background start (`scheduleRecoveryPass`). */
const recoveryAlarm = { delayInMinutes: timings.recoveryDelayMs / 60_000 };
/** Warn when less than this is free before a video recording (≈2.5 h at 2.5 Mbps). */
const VIDEO_HEADROOM_BYTES = 3 * 1024 ** 3;

const opfsAvailable = (): boolean =>
  typeof navigator.storage?.getDirectory === 'function' &&
  typeof FileSystemWritableFileStream !== 'undefined';

const openScratch = (name: string) =>
  createOpfsScratchFile({ storage: navigator.storage, name: `zen-recorder-${name}.webm` });

/** The scratch-file helpers, for the test build's OPFS probe. */
const scratch = { opfsAvailable, openScratch };

/**
 * The recovery pass: saves the recordings no tab claims any more, then deletes the chunks and the
 * meeting events no recording was stored for. None rejects: each logs what it could not do and
 * goes on. Only the recordings are judged by `timings`: stray chunks wait a day.
 */
const runRecoveryPass = async (
  deps: Parameters<typeof recoverOrphans>[0] & Parameters<typeof deleteStrayEvents>[0],
): Promise<number | undefined> => {
  const { comeBackAt } = await recoverOrphans({ ...deps, staleMs: timings.abandonedAfterMs });
  await deleteStrayChunks(deps);
  await deleteStrayEvents(deps);
  return comeBackAt;
};

/**
 * After a pass: it comes back once a recording it left, because a page might still feed it, counts
 * as abandoned. A browser started again seconds after it was killed holds such a recording, and
 * no later start may come for it.
 */
const comeBack = async (comeBackAt: number | undefined): Promise<void> => {
  if (comeBackAt !== undefined) await browser.alarms.create(RECOVERY_ALARM, { when: comeBackAt });
};

/** Sets the recovery alarm at a start, and keeps one already set. */
const planRecoveryPass = (warn: (message: string, detail?: unknown) => void) =>
  scheduleRecoveryPass({
    alarmSet: async () => (await browser.alarms.get(RECOVERY_ALARM)) !== undefined,
    schedule: () => browser.alarms.create(RECOVERY_ALARM, recoveryAlarm),
    warn,
  });

/** The finalize step's remux, loaded when a recording is finalized (`loadRemux`). */
const remux: Parameters<typeof finalizeRecording>[0]['remux'] = async (blob, mimeType) => {
  const strategy = pickFinalizeStrategy({ byteSize: blob.size, opfsAvailable: opfsAvailable() });
  const remuxWebm = await loadRemux();
  return remuxWebm(blob, mimeType, {
    strategy,
    openScratch: () => openScratch(crypto.randomUUID()),
  });
};

/**
 * While a background that stops when idle saves a file, the recovery pass is due within its delay:
 * Chrome can stop the worker anyway (a crash of its process), and the recording it left
 * `finalizing` was saved only once something else started the worker again. The call is also what
 * keeps the worker alive meanwhile (`createKeepAlive`).
 */
const comeBackForTheSave = (warn: (message: string, detail?: unknown) => void) => () =>
  ensureRecoveryBy(
    {
      scheduledAt: async () => (await browser.alarms.get(RECOVERY_ALARM))?.scheduledTime,
      scheduleAt: (when) => browser.alarms.create(RECOVERY_ALARM, { when }),
      warn,
    },
    Date.now() + timings.recoveryDelayMs,
  );

/**
 * The finalize, held by the keep-alive from its first read of the chunks to the saved file: a long
 * remux makes no extension call, and a background that stops when idle stops meanwhile.
 */
const finalizeKeptAlive = (
  keepAlive: KeepAlive,
  deps: Parameters<typeof finalizeRecording>[0],
): ReturnType<typeof finalizeRecording> => {
  const finalize = finalizeRecording(deps);
  return (recordingId, options) => keepAlive.hold(() => finalize(recordingId, options));
};

/**
 * Every file is saved through this one queue: two downloads of the same new name at the same moment
 * can both be lost. The object URLs it downloads from are made where the platform makes them.
 */
const createDownloadsSave = (objectUrls: ObjectUrls) =>
  createSaveQueue((blob, path, own) =>
    saveBlobToDownloads(blob, path, {
      download: (options) => browser.downloads.download(options),
      search: (query) => browser.downloads.search(query),
      createObjectURL: (b) => objectUrls.create(b),
      revokeObjectURL: (url) => objectUrls.revoke(url),
      cancel: (id) => browser.downloads.cancel(id),
      setTimeout: (handler, ms) => self.setTimeout(handler, ms),
      ...own,
    }),
  );

/** The browser's notification that a recording's file was saved; one it cannot show is left out. */
const notifySaved = (info: { filename: string; recovered: boolean }) =>
  void browser.notifications
    .create({
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icons/128.png'),
      title: info.recovered ? 'Meeting recording recovered' : 'Meeting recording saved',
      message: info.filename,
    })
    .catch(() => undefined);

export default defineBackground({
  type: 'module',
  main() {
    const diagnostics = createDiagnosticsLog({
      load: async () => (await browser.storage.local.get('diagnostics'))['diagnostics'],
      save: (entries) => browser.storage.local.set({ diagnostics: entries }),
    });
    const note = (level: 'info' | 'warn' | 'error', message: string) =>
      diagnostics.append({ level, source: 'background', message });
    const warn = (message: string, detail?: unknown) => {
      console.warn(`[zen-recorder] ${message}`, detail ?? '');
      note('warn', detail === undefined ? message : `${message} ${String(detail)}`);
    };
    const platform = createBackgroundPlatform(PLATFORM, comeBackForTheSave(warn));

    const queuedSave = createDownloadsSave(platform.objectUrls);
    // A test build (`pnpm build:e2e`) lets the end-to-end run inject faults and read the background
    // through probes. The bundler replaces the condition with a constant, so a release build has
    // none of it.
    const testBuild =
      import.meta.env.WXT_E2E === '1'
        ? createBackgroundTestBuild(openChunkStore(), queuedSave)
        : null;
    const store = testBuild?.store ?? openChunkStore();
    const events = openEventStore();
    const save = testBuild?.save ?? queuedSave;
    // A saved recording's meeting notes, written after it, on a queue of their own.
    const notes = createBackgroundNotes({ store, events, loadSettings, save, warn });

    const finalize = finalizeKeptAlive(platform.keepAlive, {
      store,
      copyChunks: platform.copyChunks,
      loadSettings,
      remux,
      save,
      onSaved: (info) => {
        note('info', `saved ${info.filename} (${info.chunkCount} chunks, ${info.byteSize} bytes)`);
        manager.notifyRecording(info.recordingId, { type: 'saved', ...info });
        notes.write(info.recordingId);
        notifySaved(info);
      },
      onFailed: (recordingId, message) => {
        note('error', `finalize ${recordingId} failed: ${message}`);
        manager.notifyRecording(recordingId, { type: 'error', recordingId, message });
      },
      warn,
    });

    const manager = createRecordingManager({
      store,
      events,
      loadSettings,
      finalize,
      onSnapshotsChanged: (snapshots) => void updateBadge(snapshots, browser.action, warn),
      onLog: (log, tabId) => diagnostics.append({ ...log, source: `page:${tabId}` }),
      onRecordingStarted: (info) => {
        note(
          'info',
          `recording ${info.recordingId} started: ${info.title} (${info.mimeType}${info.hasVideo ? ', video' : ''})`,
        );
        if (!info.hasVideo) return;
        void checkStorageHeadroom({
          estimate: () => navigator.storage.estimate(),
          needBytes: VIDEO_HEADROOM_BYTES,
        }).then(({ ok, freeBytes }) => {
          if (ok || freeBytes === null) return;
          const gb = (freeBytes / 1024 ** 3).toFixed(1);
          manager.notifyRecording(info.recordingId, {
            type: 'error',
            recordingId: info.recordingId,
            message: `only ${gb} GB of browser storage is free; a long video recording may fail`,
          });
        });
      },
      setTimeout: (handler, ms) => setTimeout(handler, ms),
      warn,
      ...(platform.decode ? { decode: platform.decode } : {}),
    });

    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== TAB_PORT_NAME || testBuild?.admit(port) === false) return;
      manager.handlePort(port);
    });
    // A closed tab's own end can be lost on the way: the browser's word ends its recording.
    const closedTabs = watchClosedTabs(browser.tabs.onRemoved, (id) => manager.tabClosed(id));
    const pressShortcut = listenForShortcut(manager, warn);
    browser.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name !== RECOVERY_ALARM) return;
      const claimedIds = () => manager.claimedRecordingIds();
      void runRecoveryPass({ store, events, claimedIds, finalize, warn }).then((comeBackAt) =>
        // Notes a stopped background left due, after the recordings this pass saved.
        notes
          .writeDue()
          .catch((error: unknown) => warn('could not look for meeting notes still due:', error))
          .then(() => comeBack(comeBackAt))
          .catch((error: unknown) => warn('could not plan the next recovery pass:', error)),
      );
    });
    void planRecoveryPass(warn);

    const fileManager = testBuild?.fileManager ?? browser.downloads;
    registerBackgroundHandlers({
      onMessage: getExtensionMessaging().onMessage,
      manager,
      store,
      events,
      loadSettings,
      saveSettings,
      finalize,
      writeNotes: notes.writeNow,
      downloads: {
        search: (query) => browser.downloads.search(query),
        show: async (id) => fileManager.show(id),
        showDefaultFolder: () => fileManager.showDefaultFolder(),
      },
      diagnostics,
      staleMs: timings.abandonedAfterMs,
      ...(testBuild && {
        probes: testBuild.probes({
          manager,
          store,
          diagnostics,
          closedTabs,
          events,
          objectUrls: platform.objectUrls,
          pressShortcut,
          ...scratch,
        }),
      }),
    });

    getSettingsItem().watch((settings) => manager.broadcastSettings(parseSettings(settings)));
    browser.runtime.onInstalled.addListener(() => {
      void navigator.storage?.persist?.().catch(() => undefined);
    });
    platform.watchOpenTabs(() => manager.tabs().map((tab) => tab.tabId), warn);
    note('info', `background started (${browser.runtime.getManifest().version})`);
    console.info('[zen-recorder] background ready');
  },
});
