/**
 * What a share's track says of itself: its surface, and Chrome's `restrictOwnAudio`, which
 * TypeScript's DOM lacks.
 */
export interface ShareAudioSettings {
  displaySurface?: string;
  restrictOwnAudio?: boolean;
}

/**
 * Whether the recording takes a share's sound, by what was shared (`displaySurface` of its
 * picture). A tab's sound is that tab's alone: the others hear it, and the recording has nothing
 * like it. A screen's sound is everything the machine plays, a window's its application's (the
 * browser's own for a browser window): both hold the meeting page's sound, which the recording
 * has already from the call, unless the browser keeps the page's own out (`restrictOwnAudio`,
 * Chrome on Windows and macOS). Mixed in, the others would be heard twice, the second time late.
 * A share that names no surface is left out the same way.
 */
export function mixesShareAudio(
  surface: string | undefined,
  settings: ShareAudioSettings,
): boolean {
  return surface === 'browser' || settings.restrictOwnAudio === true;
}
