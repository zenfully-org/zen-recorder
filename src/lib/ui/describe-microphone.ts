import type { TabSnapshot } from '@/lib/types';

/**
 * The microphone a meeting tab records, in words: its name, or why there is none. A microphone the
 * browser ended (unplugged, or Chrome's audio service gone) with none opened since is disconnected:
 * it was there, so "not detected yet" would send the person looking for a microphone that never
 * came.
 */
export function describeMicrophone(snapshot: Pick<TabSnapshot, 'micLabel' | 'micLost'>): string {
  if (snapshot.micLabel) return snapshot.micLabel;
  return snapshot.micLost ? 'Disconnected' : 'Not detected yet';
}
