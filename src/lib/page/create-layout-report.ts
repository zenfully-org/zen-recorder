/**
 * Says in Diagnostics when the provider recognizes a call by its media alone: the page shows none
 * of the call screens the provider knows (`MeetingState.unknownLayout`), as when the service
 * redraws its UI. The call records all the same, but what the provider reads off the screen (who
 * is in the call, the microphone's state, the number of people) may be missing, and the next
 * version should know the new screen: this line is how the first call on it shows it. Once per
 * thing missing, since the page is read every second.
 */
import type { MeetingState } from '@/lib/providers/types';

export interface LayoutReportDeps {
  log: (level: 'warn', message: string) => void;
}

export function createLayoutReport(
  deps: LayoutReportDeps,
): (meeting: Pick<MeetingState, 'unknownLayout'>) => void {
  const reported = new Set<string>();
  return ({ unknownLayout }) => {
    if (unknownLayout === undefined || reported.has(unknownLayout)) return;
    reported.add(unknownLayout);
    deps.log(
      'warn',
      `in a call on a screen this version does not know (${unknownLayout}): recording it by its media, without who is in the call`,
    );
  };
}
