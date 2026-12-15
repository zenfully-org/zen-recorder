/**
 * The meeting page's audio warm-up (`createAudioWarmup`) on the page's own window: its context has
 * the mixer's options, so the mixer joins the same graph; it opens one only once the browser's
 * autoplay policy allows it; and it times the graph's start on the page's clock.
 */
import { canStartAudioContext } from '@/lib/page/can-start-audio-context';
import {
  type AudioWarmup,
  createAudioWarmup,
  type WarmContext,
} from '@/lib/page/create-audio-warmup';
import { type AudioOutput, mixerContextOptions } from '@/lib/page/mixer-context-options';

export interface PageWarmupDeps {
  win: {
    AudioContext: new (options: AudioContextOptions) => WarmContext;
    navigator: object;
    performance: { now(): number };
  };
  /** The context that keeps the graph running; by default the page's, with the mixer's options. */
  createWarmContext?: (() => WarmContext) | undefined;
  /** Whether the mixer's context opens an output device; this one matches it. */
  audioOutput?: AudioOutput | undefined;
  log: (level: 'info' | 'warn', message: string) => void;
}

export function createPageWarmup(deps: PageWarmupDeps): AudioWarmup {
  const { win, createWarmContext, log } = deps;
  const options = mixerContextOptions(deps.audioOutput ?? 'device');
  return createAudioWarmup({
    createContext: createWarmContext ?? (() => new win.AudioContext(options)),
    canStart: () => canStartAudioContext(win.navigator),
    now: () => win.performance.now(),
    onLog: log,
  });
}
