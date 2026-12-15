/**
 * Builds Google Meet's call DOM in happy-dom: the call controls (Material Symbols ligatures, which
 * Meet keeps in every UI language), the people badge (`data-avatar-count`, the user included), and
 * a tile per participant carrying `data-participant-id` and a
 * pooled media slot (`data-tile-media-id`), with a `<video>` while the camera is on and none while
 * it is off. The user's tile holds the self view's controls (`frame_person`). A presentation is a
 * second tile of its presenter's id. Names are invented; a person's id follows from their name, so
 * the same call built again keeps every id, and only the media slots move.
 */
import { createFakeVideoTile } from '@/test/fakes/create-fake-video-tile';

interface FakeMeetPerson {
  name: string;
  /** False: the camera is off, the tile shows the person's avatar and no `<video>`. */
  camera?: boolean;
}

interface FakeMeetCallOptions {
  /** The user's own name. */
  self?: string;
  others?: FakeMeetPerson[];
  /** One of `others` presents their screen. */
  share?: { by: string } | null;
}

export interface FakeMeetPage {
  /** "Still trying to get in…": the call controls are there, the tiles are not. */
  showLobby(): void;
  /** In the call: the controls, the user's tile, one tile per person and the presentation. */
  showCall(options?: FakeMeetCallOptions): void;
  /**
   * In the call, shown in a picture-in-picture window (Meet's "Open picture-in-picture", Chrome
   * 157, 2026-12-12): the controls and the people badge stay on the page, the tiles go to
   * `pictureInPicture`'s document with a second set of controls.
   */
  showCallInPictureInPicture(pictureInPicture: Document, options?: FakeMeetCallOptions): void;
}

const participantId = (name: string): string => `spaces/x/devices/${encodeURIComponent(name)}`;

export function createFakeMeetPage(doc: Document): FakeMeetPage {
  let slot = 0;
  const controls = (on = doc): HTMLElement => {
    const icon = on.createElement('i');
    icon.className = 'google-symbols';
    icon.textContent = 'call_end';
    return icon;
  };
  const tile = (name: string, options: { camera?: boolean; self?: boolean } = {}, on = doc) =>
    createFakeVideoTile(on, {
      participantId: participantId(name),
      tileMediaId: `m${++slot}`,
      name,
      self: options.self ?? false,
      withoutVideo: options.camera === false,
    }).container;
  const badge = (count: number): HTMLElement => {
    const element = doc.createElement('span');
    element.setAttribute('data-avatar-count', String(count));
    element.textContent = String(count);
    return element;
  };
  const tiles = (
    on: Document,
    { self = 'You', others = [], share = null }: FakeMeetCallOptions,
  ) => [
    tile(self, { self: true }, on),
    ...others.map(({ name, camera }) => tile(name, camera === undefined ? {} : { camera }, on)),
    ...(share ? [tile(share.by, {}, on)] : []),
  ];
  return {
    showLobby: () => doc.body.append(controls()),
    showCall(options = {}) {
      doc.body.append(controls(), badge((options.others ?? []).length + 1), ...tiles(doc, options));
    },
    showCallInPictureInPicture(pictureInPicture, options = {}) {
      doc.body.append(controls(), badge((options.others ?? []).length + 1));
      pictureInPicture.body.append(controls(pictureInPicture), ...tiles(pictureInPicture, options));
    },
  };
}
