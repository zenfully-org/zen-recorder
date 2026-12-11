import type { DrawnBadge } from './read-drawn-badge';

/**
 * What Firefox cuts off the toolbar badge's text, in words, or null when all of it shows: the
 * badge hides what overflows it, without an ellipsis, so a text wider than the badge loses its end.
 */
export function describeBadgeCut(drawn: DrawnBadge | null): string | null {
  if (drawn === null || drawn.scrollWidth <= drawn.clientWidth) return null;
  return `Firefox cuts the badge's "${drawn.text}": it needs ${drawn.scrollWidth} px, and the badge is ${drawn.clientWidth} px wide`;
}

/** How the browser window draws the badge, for a log line. */
export function describeDrawn(drawn: DrawnBadge | null): string {
  if (drawn === null) return 'drawn: not readable in this browser';
  return `drawn "${drawn.text}" ${drawn.scrollWidth} px in ${drawn.clientWidth} px`;
}
