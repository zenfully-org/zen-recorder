/**
 * Patches `navigator.mediaDevices.getUserMedia` so we observe the microphone track Meet itself
 * acquired. Recording a clone of that track means we use exactly the device (and the echo
 * cancellation / noise suppression settings) Meet uses, without a second permission prompt. The
 * patch goes where the method lives (`findPropertyOwner`: `MediaDevices.prototype` in a browser),
 * so a script that patches the prototype later, such as another extension's microphone effect,
 * still runs.
 */
import { findPropertyOwner } from './find-property-owner';

export interface GetUserMediaHookHandle {
  uninstall(): void;
}

export function installGetUserMediaHook(
  mediaDevices: Pick<MediaDevices, 'getUserMedia'>,
  onMicTrack: (track: MediaStreamTrack) => void,
): GetUserMediaHookHandle {
  const owner = findPropertyOwner(mediaDevices, 'getUserMedia');
  const original = mediaDevices.getUserMedia;
  const patched = new Proxy(original, {
    apply(target, thisArg, args) {
      const result: Promise<MediaStream> = Reflect.apply(target, thisArg, args);
      result
        .then((stream) => {
          for (const track of stream.getAudioTracks()) onMicTrack(track);
        })
        .catch(() => {
          /* Meet handles its own errors; nothing to observe. */
        });
      return result;
    },
  });
  const define = (value: typeof original) =>
    Object.defineProperty(owner, 'getUserMedia', {
      configurable: true,
      writable: true,
      value,
    });
  define(patched);
  return {
    uninstall: () => {
      if (Reflect.get(owner, 'getUserMedia') === patched) define(original);
    },
  };
}
