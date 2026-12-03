import { describe, expect, it } from 'vitest';
import { teamsTitleFromDocumentTitle } from './teams-title-from-document-title';

describe('teamsTitleFromDocumentTitle', () => {
  it.each([
    ['Weekly sync | Microsoft Teams', 'Weekly sync'],
    ['Weekly sync', 'Weekly sync'],
    ['  Planning | Q4   |  Microsoft Teams ', 'Planning | Q4'],
    // Teams puts its unread count in front, and it changes during the call.
    ['(26) Calendar | Weekly sync | Microsoft Teams', 'Calendar | Weekly sync'],
    ['(99+) Weekly sync | Microsoft Teams', 'Weekly sync'],
    ['(1)Weekly sync', 'Weekly sync'],
    ['(Draft) Weekly sync', '(Draft) Weekly sync'],
  ])('cleans "%s"', (title, expected) => {
    expect(teamsTitleFromDocumentTitle(title)).toBe(expected);
  });

  it.each([[''], ['Microsoft Teams'], [' | Microsoft Teams'], ['(3) Microsoft Teams']])(
    'falls back to a generic title for "%s"',
    (title) => {
      expect(teamsTitleFromDocumentTitle(title)).toBe('Microsoft Teams meeting');
    },
  );
});
