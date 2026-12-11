import type { ContentScript } from '@/lib/protocol/parse-content-scripts';

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** One script put into one tab (`scripting.executeScript`). */
export interface Injection {
  tabId: number;
  files: string[];
  world: ContentScript['world'];
  allFrames: boolean;
}

export interface InjectContentScriptsDeps {
  /** The manifest's content scripts, in its order (`parseContentScripts`). */
  scripts: readonly ContentScript[];
  /** The open tabs whose address one of `matches` takes (`tabs.query({ url })`). */
  queryTabs: (matches: string[]) => Promise<number[]>;
  execute: (injection: Injection) => Promise<void>;
  warn: (message: string) => void;
  /** When the scripts go in, as the warnings say it: `at the install or update`. */
  occasion: string;
  /**
   * The tabs whose bridge is connected to the background: their scripts run already (a site taken
   * away and given back leaves them running), and a second bridge would compete with the first.
   */
  connected: readonly number[];
}

/**
 * Puts the manifest's content scripts into the tabs that were open before an install or an update,
 * or before the person granted the extension a site they had withheld, which Chrome leaves
 * without them: each script in the manifest's order, into every tab it matches,
 * so a service's MAIN-world hook comes before its bridge. A tab or a query that fails is said in a
 * warning and stops nothing else. Returns how many scripts went in.
 */
export async function injectContentScripts(deps: InjectContentScriptsDeps): Promise<number> {
  let injected = 0;
  for (const script of deps.scripts) {
    const name = script.files.join(', ');
    const tabs = await deps.queryTabs(script.matches).catch((error: unknown) => {
      deps.warn(`could not list the tabs for ${name} ${deps.occasion}: ${describeError(error)}`);
      return [];
    });
    for (const tabId of tabs.filter((tab) => !deps.connected.includes(tab))) {
      try {
        await deps.execute({
          tabId,
          files: script.files,
          world: script.world,
          allFrames: script.allFrames,
        });
        injected += 1;
      } catch (error) {
        deps.warn(
          `could not put ${name} into tab ${tabId} ${deps.occasion}: ${describeError(error)}`,
        );
      }
    }
  }
  return injected;
}
