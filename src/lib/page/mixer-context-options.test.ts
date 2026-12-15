import { describe, expect, it } from 'vitest';
import { mixerContextOptions } from './mixer-context-options';

describe('mixerContextOptions', () => {
  it.each([
    {
      output: 'device' as const,
      // Firefox runs a graph only where it can open an output device.
      expected: { sampleRate: 48_000, latencyHint: 'playback' },
    },
    {
      output: 'none' as const,
      // Chrome stands a context with a device still for about a second when its muted tab is
      // unmuted; one made without a device runs on.
      expected: { sampleRate: 48_000, latencyHint: 'playback', sinkId: { type: 'none' } },
    },
  ])('gives a context for output $output what it needs', ({ output, expected }) => {
    expect(mixerContextOptions(output)).toEqual(expected);
  });
});
