import { browser } from '#imports';
import { toggleActiveTab } from '@/lib/background/toggle-active-tab';

/** The manifest's command, which the keyboard shortcut runs. */
const TOGGLE_RECORDING = 'toggle-recording';

/**
 * Starts or stops a recording when the browser runs the keyboard shortcut's command
 * (`toggleActiveTab`), and returns what the command runs: a test build runs it without the keys,
 * which CDP never delivers to Chrome's shortcuts.
 */
export function listenForShortcut(
  manager: { toggle: (tabId: number) => boolean },
  warn: (message: string, detail?: unknown) => void,
): () => Promise<void> {
  const press = () =>
    toggleActiveTab({
      queryTabs: (query) => browser.tabs.query(query),
      toggle: (tabId) => manager.toggle(tabId),
      warn,
    });
  browser.commands.onCommand.addListener((command) => {
    if (command === TOGGLE_RECORDING) void press();
  });
  return press;
}
