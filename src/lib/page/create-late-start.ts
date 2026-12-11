/**
 * A page session that started after its page loaded: the browser put the add-on's scripts into a
 * tab that was open before it (an install, an enable, site access given later), after the page had
 * opened its microphone and its call. The hooks that hear them were not there, so a recording would
 * hold the video and digital silence, and the call's end would go unnoticed. Nothing records there:
 * the page is no meeting to the lifecycle, Record is refused with a reason that names the reload,
 * the snapshot says the tab needs one while the page names a meeting, and Diagnostics hear it once
 * from each bridge that configures the page. The browser can put the recorder into the page before
 * the bridge, and a line sent then is lost.
 */
import type { TabSnapshot } from '@/lib/types';

export interface LateStart {
  /** Whether the lifecycle may treat a page that names a meeting as one to record. */
  records(meetingId: string | null): boolean;
  /** What the snapshot says about it. */
  snapshot(meetingId: string | null): Pick<TabSnapshot, 'reloadNeeded'>;
  /** A bridge configured the page: the first time this bridge does, Diagnostics hear it. */
  configured(bridgeId: string | undefined): void;
  /** Why Record was refused. */
  readonly refusal: string;
}

const LINE =
  "Zen Recorder started after this page loaded: the page's microphone and call were opened before it, so nothing records in this tab; reload the tab to record its calls";

export function createLateStart(
  startedLate: boolean,
  log: (level: 'warn', message: string) => void,
): LateStart {
  let told: string | undefined | null = null;
  return {
    records: (meetingId) => meetingId !== null && !startedLate,
    snapshot: (meetingId) => (startedLate && meetingId !== null ? { reloadNeeded: true } : {}),
    configured(bridgeId) {
      if (!startedLate || told === bridgeId) return;
      told = bridgeId;
      log('warn', LINE);
    },
    refusal: startedLate
      ? 'Zen Recorder started after this page loaded; reload the tab to record'
      : 'the page names no meeting to record',
  };
}
