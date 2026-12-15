/**
 * Test builds only: a steady tone of `frequency` Hz as a track, from an audio context of the
 * page's window, for the stand-in screen's shared tab sound (`installDisplayMediaStub`). A tone of
 * its own in the saved file says the share's sound was recorded, apart from the fake microphone's
 * and the call's.
 */
export function playTone(win: Window & typeof globalThis, frequency: number): MediaStreamTrack {
  const context = new win.AudioContext();
  const tone = context.createOscillator();
  tone.frequency.value = frequency;
  // −20 dB, so the tone mixed with the call and the microphone stays clear of clipping.
  const level = context.createGain();
  level.gain.value = 0.1;
  const output = context.createMediaStreamDestination();
  tone.connect(level).connect(output);
  tone.start();
  const [track] = output.stream.getAudioTracks();
  if (!track) throw new Error('the tone has no track');
  return track;
}
