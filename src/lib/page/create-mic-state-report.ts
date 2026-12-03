/**
 * Says in Diagnostics when the page shows the user's microphone control in a state the provider
 * does not know (`MeetingState.unknownMicState`), as when the service starts writing a new value.
 * The provider cannot tell then whether the microphone is muted, so it records: a call recorded
 * without the user's voice is the worse loss. This line is how the first call with the new state
 * shows it, so the next version can learn it. Once per state, since the page is read every second.
 */
import type { MeetingState } from '@/lib/providers/types';

export interface MicStateReportDeps {
  log: (level: 'warn', message: string) => void;
}

export function createMicStateReport(
  deps: MicStateReportDeps,
): (meeting: Pick<MeetingState, 'unknownMicState'>) => void {
  const reported = new Set<string>();
  return ({ unknownMicState }) => {
    if (unknownMicState === undefined || reported.has(unknownMicState)) return;
    reported.add(unknownMicState);
    deps.log(
      'warn',
      `the microphone button shows a state this version does not know (${unknownMicState}): recording the microphone as if it were on`,
    );
  };
}
