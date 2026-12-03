/**
 * What Diagnostics say about the meeting the provider reads, at every reading: a call at an
 * address the provider does not know (`createAddressReport`), which records nothing, and a call on
 * a screen it does not know (`createLayoutReport`), which records by its media. Each says it once.
 */
import { type AddressReportDeps, createAddressReport } from '@/lib/page/create-address-report';
import { createLayoutReport } from '@/lib/page/create-layout-report';
import type { MeetingState } from '@/lib/providers/types';

export function createMeetingReports(
  deps: AddressReportDeps,
): (meeting: Pick<MeetingState, 'meetingId' | 'admitted' | 'unknownLayout'>) => void {
  const reportAddress = createAddressReport(deps);
  const reportLayout = createLayoutReport(deps);
  return (meeting) => {
    reportAddress(meeting);
    reportLayout(meeting);
  };
}
