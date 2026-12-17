/** What the shortcut reads of a tab: its id, and the split view it shares with another tab. */
export interface ShortcutTab {
  id?: number | undefined;
  splitViewId?: number | undefined;
}

/** The two questions the shortcut asks the browser's `tabs.query`. */
export type TabQuery = { active: true; currentWindow: true } | { splitViewId: number };

/**
 * `tabs.SPLIT_VIEW_ID_NONE`: the tab is in no split view. Chrome and Firefox both name it -1, and
 * a browser without split views leaves `splitViewId` out.
 */
const NOT_SPLIT = -1;

/**
 * The keyboard shortcut starts or stops the recording of the active tab. The page judges a start:
 * one that names no meeting refuses it and says why in Diagnostics. A split view shows two tabs
 * side by side and only one is active: the person types notes in one pane beside the call in the
 * other, so when the active tab has no recorder, the shortcut acts on the tab beside it that has
 * one. It runs from the command's listener without being awaited, so it never rejects: a browser
 * that cannot name the active tab is reported to `warn` (Diagnostics).
 */
export async function toggleActiveTab(deps: {
  queryTabs: (query: TabQuery) => Promise<ShortcutTab[]>;
  /** Starts or stops the tab's recording; false for a tab with no recorder. */
  toggle: (tabId: number) => boolean;
  warn: (message: string, detail?: unknown) => void;
}): Promise<void> {
  try {
    const [tab] = await deps.queryTabs({ active: true, currentWindow: true });
    if (tab?.id === undefined || deps.toggle(tab.id)) return;
    const { id, splitViewId } = tab;
    if (splitViewId === undefined || splitViewId === NOT_SPLIT) return;
    const beside = await deps.queryTabs({ splitViewId });
    beside.some((other) => other.id !== undefined && other.id !== id && deps.toggle(other.id));
  } catch (error) {
    deps.warn('could not find the active tab for the shortcut:', error);
  }
}
