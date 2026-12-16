/**
 * Wakes the page every `periodMs` of the audio graph's clock, for a browser that throttles a hidden
 * page's timers: Chrome wakes them once a second, or once a minute, unless the page made a sound in
 * the last 30 s, while the events of a running audio graph keep their rate. A chain of
 * `ConstantSourceNode`s, each stopped on a grid from the moment it started, wakes the page with its
 * `ended` event, and the handler starts the next. They play through a silent gain to the
 * destination, which pulls them through the graph: an unpulled source never ends. A beat the graph
 * passed before the page heard the last `ended` (a busy main thread, a context that stood still) is
 * skipped, not caught up. Returns what stops the wakes.
 */
export function wakeOnAudioClock(
  context: Pick<
    BaseAudioContext,
    'currentTime' | 'createConstantSource' | 'createGain' | 'destination'
  >,
  periodMs: number,
  handler: () => void,
): () => void {
  const period = periodMs / 1000;
  const origin = context.currentTime;
  const quiet = context.createGain();
  quiet.gain.value = 0;
  quiet.connect(context.destination);
  let beat = 0;
  let stopped = false;

  const next = (): ConstantSourceNode => {
    // The epsilon keeps a time that sits on a beat from rounding below it.
    beat = Math.max(beat + 1, Math.floor((context.currentTime - origin) / period + 1e-9) + 1);
    const source = context.createConstantSource();
    source.connect(quiet);
    source.onended = () => {
      source.disconnect();
      if (stopped) return;
      handler();
      pending = next();
    };
    source.start();
    source.stop(origin + beat * period);
    return source;
  };

  let pending = next();
  return () => {
    stopped = true;
    pending.disconnect();
    quiet.disconnect();
  };
}
