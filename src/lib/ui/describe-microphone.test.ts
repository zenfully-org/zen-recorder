import { describe, expect, it } from 'vitest';
import type { TabSnapshot } from '@/lib/types';
import { describeMicrophone } from './describe-microphone';

describe('describeMicrophone', () => {
  it.each<{ name: string; snapshot: Pick<TabSnapshot, 'micLabel' | 'micLost'>; words: string }>([
    {
      name: 'the microphone the page has open',
      snapshot: { micLabel: 'USB mic' },
      words: 'USB mic',
    },
    { name: 'none open yet', snapshot: { micLabel: null }, words: 'Not detected yet' },
    { name: 'one without a name', snapshot: { micLabel: '' }, words: 'Not detected yet' },
    {
      name: 'one the browser ended, none open since',
      snapshot: { micLabel: null, micLost: true },
      words: 'Disconnected',
    },
  ])('names $name', ({ snapshot, words }) => {
    expect(describeMicrophone(snapshot)).toBe(words);
  });
});
