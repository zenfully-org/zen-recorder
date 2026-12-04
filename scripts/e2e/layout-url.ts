/** The fixture's meeting address with a call layout in its query (`?layout=2026-12`). */
import type { FixtureTarget } from './targets';
import { meetingUrl } from './targets';

export function layoutUrl(target: FixtureTarget, layout: string): string {
  const joiner = target.meetingPath.includes('?') ? '&' : '?';
  return meetingUrl(target, `${target.meetingPath}${joiner}layout=${layout}`);
}
