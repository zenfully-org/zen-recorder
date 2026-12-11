import { parseOffscreenRequest } from './parse-offscreen-request';

describe('parseOffscreenRequest', () => {
  it('accepts a request for the object URL of a Blob, keeping the Blob', () => {
    const blob = new Blob(['x']);

    const parsed = parseOffscreenRequest({ type: 'createObjectURL', blob });

    expect(parsed).toEqual({ type: 'createObjectURL', blob });
    expect(parsed && 'blob' in parsed ? parsed.blob : null).toBe(blob);
  });

  it('accepts a request to revoke an object URL', () => {
    expect(
      parseOffscreenRequest({ type: 'revokeObjectURL', url: 'blob:chrome-extension://a/b' }),
    ).toEqual({
      type: 'revokeObjectURL',
      url: 'blob:chrome-extension://a/b',
    });
  });

  it.each([
    ['an unknown type', { type: 'download', url: 'blob:x' }],
    ['a request without its Blob', { type: 'createObjectURL', blob: 'x' }],
    ['a revoke of an address that is no object URL', { type: 'revokeObjectURL', url: 'https://x' }],
    ['no object', 'createObjectURL'],
  ])('refuses %s', (_label, input) => {
    expect(parseOffscreenRequest(input)).toBeNull();
  });
});
