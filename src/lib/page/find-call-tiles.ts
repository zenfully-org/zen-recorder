/**
 * The call's tiles where the page shows them, with the size of the window they are laid out in.
 *
 * A page can show its call in a picture-in-picture window of its own (Chrome's Document
 * Picture-in-Picture): Meet moves its tiles there, from its "Open picture-in-picture" and by itself
 * when the person switches tabs, and leaves the page a notice that the call is in another window.
 * The recording drew that notice's empty stage, "No video tiles", for as long as the window was
 * open. The window floats above every other, so its tiles are what the person sees: the recording
 * lays them out as that window shows them. Without one, or with one that holds no tiles, the
 * page's.
 */
import type { CallWindow, MeetingWindow } from '@/lib/providers/types';
import type { VideoTile } from '@/lib/types';
import type { FoundTiles } from '@/lib/video/create-tile-compositor';

const tilesOf = (win: CallWindow, findTiles: (root: ParentNode) => VideoTile[]): FoundTiles => ({
  tiles: findTiles(win.document),
  viewport: { width: win.innerWidth, height: win.innerHeight },
});

export function findCallTiles(
  win: MeetingWindow,
  findTiles: (root: ParentNode) => VideoTile[],
): FoundTiles {
  const pictureInPicture = win.documentPictureInPicture?.window ?? null;
  const shown = pictureInPicture ? tilesOf(pictureInPicture, findTiles) : null;
  return shown && shown.tiles.length > 0 ? shown : tilesOf(win, findTiles);
}
