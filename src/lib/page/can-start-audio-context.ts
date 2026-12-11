/**
 * Whether a new `AudioContext` would start now, by the browser's autoplay policy. Firefox keeps a
 * context suspended, and warns in the page's console, while the page may not play audio: until a
 * click or key press in it, unless it captures the microphone, camera or screen or the site may
 * autoplay. `navigator.getAutoplayPolicy('audiocontext')` (Autoplay Policy Detection) answers that
 * check. Not in TypeScript's DOM types, so it is read and its answer validated here. Chrome has no
 * such method; it starts a context once the page has had a click or key press, which
 * `navigator.userActivation.hasBeenActive` says. When the browser can say neither, the context is
 * tried.
 */
import { parseAutoplayPolicy } from '@/lib/protocol/parse-autoplay-policy';

/** The page's sticky user activation, when the browser reports one. */
const hasBeenActive = (navigator: object): boolean | null => {
  const activation: unknown = Reflect.get(navigator, 'userActivation');
  if (typeof activation !== 'object' || activation === null) return null;
  const active: unknown = Reflect.get(activation, 'hasBeenActive');
  return typeof active === 'boolean' ? active : null;
};

export function canStartAudioContext(navigator: object): boolean {
  const getAutoplayPolicy: unknown = Reflect.get(navigator, 'getAutoplayPolicy');
  if (typeof getAutoplayPolicy !== 'function') return hasBeenActive(navigator) ?? true;
  const policy = parseAutoplayPolicy(Reflect.apply(getAutoplayPolicy, navigator, ['audiocontext']));
  return policy === null || policy === 'allowed';
}
