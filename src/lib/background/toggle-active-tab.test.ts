import { describe, expect, it, vi } from 'vitest';
import { type ShortcutTab, type TabQuery, toggleActiveTab } from './toggle-active-tab';

/** A browser's `tabs.query` over `tabs`: the active tab, or the tabs of one split view. */
function queryOver(active: ShortcutTab | undefined, tabs: ShortcutTab[]) {
  const queries: TabQuery[] = [];
  const queryTabs = async (query: TabQuery) => {
    queries.push(query);
    if ('splitViewId' in query) return tabs.filter((tab) => tab.splitViewId === query.splitViewId);
    return active ? [active] : [];
  };
  return { queryTabs, queries };
}

/** The recording manager's toggle: true for a tab whose page it knows. */
const knowing = (...known: number[]) => vi.fn((tabId: number) => known.includes(tabId));

describe('toggleActiveTab', () => {
  it('starts or stops the recording of the active tab', async () => {
    const { queryTabs } = queryOver({ id: 7 }, []);
    const toggle = knowing(7);
    const warn = vi.fn();
    await toggleActiveTab({ queryTabs, toggle, warn });
    expect(toggle.mock.calls).toEqual([[7]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['no active tab', undefined],
    ['an active tab without an id', {}],
  ])('does nothing with %s', async (_label, active) => {
    const { queryTabs } = queryOver(active, []);
    const toggle = knowing(7);
    await toggleActiveTab({ queryTabs, toggle, warn: vi.fn() });
    expect(toggle).not.toHaveBeenCalled();
  });

  it('acts on the meeting beside the active tab in a split view, the person typing in the other pane', async () => {
    const notes = { id: 2, splitViewId: 5 };
    const meeting = { id: 7, splitViewId: 5 };
    const { queryTabs } = queryOver(notes, [notes, meeting, { id: 9, splitViewId: 6 }]);
    const toggle = knowing(7, 9);
    await toggleActiveTab({ queryTabs, toggle, warn: vi.fn() });
    expect(toggle.mock.calls).toEqual([[2], [7]]);
  });

  it('acts on the active tab of a split view when it has a meeting, not on the tab beside it', async () => {
    const meeting = { id: 7, splitViewId: 5 };
    const { queryTabs, queries } = queryOver(meeting, [meeting, { id: 8, splitViewId: 5 }]);
    const toggle = knowing(7, 8);
    await toggleActiveTab({ queryTabs, toggle, warn: vi.fn() });
    expect(toggle.mock.calls).toEqual([[7]]);
    expect(queries).toEqual([{ active: true, currentWindow: true }]);
  });

  it.each([
    ['a browser that names no split view', { id: 2 }],
    ['a tab in no split view (the API says -1)', { id: 2, splitViewId: -1 }],
  ])('looks no further than the active tab in %s', async (_label, active) => {
    const { queryTabs, queries } = queryOver(active, [{ id: 7, splitViewId: -1 }]);
    const toggle = knowing(7);
    await toggleActiveTab({ queryTabs, toggle, warn: vi.fn() });
    expect(toggle.mock.calls).toEqual([[2]]);
    expect(queries).toHaveLength(1);
  });

  it('does nothing when neither tab of the split view has a meeting', async () => {
    const notes = { id: 2, splitViewId: 5 };
    const { queryTabs } = queryOver(notes, [notes, { id: 3, splitViewId: 5 }, { splitViewId: 5 }]);
    const toggle = knowing();
    await toggleActiveTab({ queryTabs, toggle, warn: vi.fn() });
    expect(toggle.mock.calls).toEqual([[2], [3]]);
  });

  it('says in Diagnostics when the browser cannot name the active tab, and resolves', async () => {
    const failure = new Error('no current window');
    const warnings: unknown[][] = [];
    const toggled = toggleActiveTab({
      queryTabs: async () => {
        throw failure;
      },
      toggle: () => true,
      warn: (...args) => warnings.push(args),
    });
    await expect(toggled).resolves.toBeUndefined();
    expect(warnings).toEqual([['could not find the active tab for the shortcut:', failure]]);
  });
});
