/**
 * Holds a page's audio as a browser that can open no audio output does, for the scenarios whose
 * recording must go a while without sound (104, 133): every audio context the page makes from then
 * on stays suspended until the page's `__e2eReleaseAudio` lets them go.
 */
import type { Page } from 'puppeteer';

declare global {
  interface Window {
    /** Lets every audio context the page made since the hold run, as an audio output would. */
    __e2eReleaseAudio?: () => void;
  }
}

/**
 * Every audio context the page makes from now on stays suspended, as in a browser that can open no
 * audio output, until `__e2eReleaseAudio` lets them go. The class is anonymous, and no function is
 * declared inside `evaluate`: the e2e run's compiler names them with a helper the page lacks.
 */
export async function holdAudio(page: Page): Promise<void> {
  await page.evaluate(() => {
    const Original = window.AudioContext;
    const held: AudioContext[] = [];
    const hold = { on: true };
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        held.push(this);
        void this.suspend();
      }
      override resume(): Promise<void> {
        return hold.on ? Promise.resolve() : super.resume();
      }
    };
    window.__e2eReleaseAudio = () => {
      hold.on = false;
      for (const context of held) void Original.prototype.resume.call(context);
    };
  });
}
