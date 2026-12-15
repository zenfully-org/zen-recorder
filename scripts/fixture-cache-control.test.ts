import { describe, expect, it } from 'vitest';
import { fixtureCacheControl } from './fixture-cache-control';

describe('fixtureCacheControl', () => {
  it.each([
    {
      name: 'a meeting page: never cached, as the services send it',
      url: '/abc-defg-hij',
      referer: undefined,
      expected: 'no-store',
    },
    {
      name: 'a meeting page asked for as cacheable: the back/forward cache may keep it',
      url: '/abc-defg-hij?cacheable',
      referer: undefined,
      expected: 'no-cache',
    },
    {
      name: 'a file the cacheable page loads',
      url: '/page-observer.js',
      referer: 'http://localhost:4175/abc-defg-hij?cacheable',
      expected: 'no-cache',
    },
    {
      name: 'a file any other page loads',
      url: '/page-observer.js',
      referer: 'http://localhost:4175/abc-defg-hij',
      expected: 'no-store',
    },
    {
      name: 'a query that only contains the word',
      url: '/abc-defg-hij?notcacheable',
      referer: undefined,
      expected: 'no-store',
    },
  ])('$name', ({ url, referer, expected }) => {
    expect(fixtureCacheControl(new URL(url, 'http://localhost:4175'), referer)).toBe(expected);
  });
});
