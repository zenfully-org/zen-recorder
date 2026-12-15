/**
 * The `cache-control` the fixture server sends. Meet, Zoom and Teams send `no-store`, which keeps
 * their pages out of the browsers' back/forward cache, and so does every fake page. A page asked
 * for with `?cacheable`, and every file it loads (its address is the request's referrer), gets
 * `no-cache` instead, so a scenario can have the browser keep that one page in the cache and
 * restore it on Back.
 */
export function fixtureCacheControl(
  url: URL,
  referer: string | undefined,
): 'no-store' | 'no-cache' {
  if (url.searchParams.has('cacheable')) return 'no-cache';
  if (referer === undefined) return 'no-store';
  const from = URL.parse(referer);
  return from?.searchParams.has('cacheable') ? 'no-cache' : 'no-store';
}
