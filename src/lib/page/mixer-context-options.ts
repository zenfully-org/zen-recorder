/**
 * The options of the recorder's audio contexts (the mixer's, and the warm-up's, which must match
 * it). The contexts play nothing: the page plays the call. Where they need no output device
 * (`'none'`), they open none (`sinkId: { type: 'none' }`, Chrome 110): Chrome plays a muted
 * tab's audio to a fake output, closes the idle device 5 s later, and opens it again at the
 * unmute (`OutputController::StartMuting`, `kStreamCloseDelaySeconds`), and every context with
 * a device stood still meanwhile, 0.85-0.98 s, which the recording kept as silence (Chrome 157).
 * Firefox runs a graph only where it can open an output device (`'device'`).
 */

/**
 * The mixer's context: 48 kHz, the rate of Opus and of WebRTC audio. Firefox runs one audio graph
 * per window, sample rate and output device, so a context opened to warm the mixer's graph up
 * must be made with these.
 */
export const MIXER_CONTEXT_OPTIONS = {
  sampleRate: 48_000,
  latencyHint: 'playback',
} as const satisfies AudioContextOptions;

/** Whether the recorder's audio contexts open an output device (`Platform.audioOutput`). */
export type AudioOutput = 'device' | 'none';

/** `AudioContextOptions` with `sinkId`, which TypeScript's DOM types do not have yet. */
export interface MixerContextOptions extends AudioContextOptions {
  sinkId?: { type: 'none' };
}

export function mixerContextOptions(output: AudioOutput): MixerContextOptions {
  return output === 'none'
    ? { ...MIXER_CONTEXT_OPTIONS, sinkId: { type: 'none' } }
    : { ...MIXER_CONTEXT_OPTIONS };
}
