/**
 * The page as a provider reads it: its address, its document, and the document of the
 * picture-in-picture window it has open (Chrome's Document Picture-in-Picture), where a service can
 * show its call. Meet moves its tiles there and keeps its call controls on the page, and a provider
 * that read the page alone found no tile: the call read as not admitted, so nothing recorded it,
 * not even on Record.
 */
import type { MeetingLocation, MeetingPage, MeetingWindow } from '@/lib/providers/types';

export function readMeetingPage(win: MeetingWindow, location: MeetingLocation): MeetingPage {
  const pictureInPicture = win.documentPictureInPicture?.window?.document;
  return { location, document: win.document, ...(pictureInPicture ? { pictureInPicture } : {}) };
}
