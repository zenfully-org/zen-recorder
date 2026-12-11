import { serveObjectUrls } from './serve-object-urls';

function setup() {
  const made: Blob[] = [];
  const revoked: string[] = [];
  const serve = serveObjectUrls({
    createObjectURL: (blob) => {
      made.push(blob);
      return `blob:chrome-extension://id/${made.length}`;
    },
    revokeObjectURL: (url) => revoked.push(url),
  });
  const answers: unknown[] = [];
  const reply = { postMessage: (message: unknown) => answers.push(message) };
  return { serve, made, revoked, answers, reply };
}

describe('serveObjectUrls', () => {
  it('makes an object URL for the Blob it is sent, and answers on the port the request carries', () => {
    const { serve, made, answers, reply } = setup();
    const blob = new Blob(['x']);

    serve({ data: { type: 'createObjectURL', blob }, ports: [reply] });

    expect(made).toEqual([blob]);
    expect(answers).toEqual([{ url: 'blob:chrome-extension://id/1' }]);
  });

  it('revokes an object URL when asked', () => {
    const { serve, revoked } = setup();

    serve({ data: { type: 'revokeObjectURL', url: 'blob:chrome-extension://id/1' }, ports: [] });

    expect(revoked).toEqual(['blob:chrome-extension://id/1']);
  });

  it('ignores a message it does not know, and makes no URL nobody would hear of (no port)', () => {
    const { serve, made, revoked, answers, reply } = setup();

    serve({ data: { type: 'download' }, ports: [reply] });
    serve({ data: { type: 'createObjectURL', blob: new Blob(['x']) }, ports: [] });

    expect(revoked).toEqual([]);
    expect(answers).toEqual([]);
    expect(made).toEqual([]);
  });
});
