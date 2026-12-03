const COUNT_RE = /^(\d+)\+?$/;

/**
 * Where the People button shows its count, newest first: in a tile (2026-12) or a badge
 * (2026-09).
 */
const COUNTS = [
  '#roster-button [data-tid="roster-button-tile"]',
  '#roster-button [data-tid="toolbar-item-badge"]',
].join(', ');

/** The number of people in the call, the user included, as the People button shows it. */
export function readTeamsRosterCount(root: ParentNode): number | null {
  const badge = root.querySelector(COUNTS);
  const count = COUNT_RE.exec(badge?.textContent?.trim() ?? '')?.[1];
  return count === undefined ? null : Number(count);
}
