/**
 * Chrome sends a `runtime.Port` message as JSON, where bytes arrive as `{}`: the bridge writes every
 * `Uint8Array` of a message as base64 before posting it (`decodePortMessage` reads it back).
 */
import { decodePortMessage } from './decode-port-message';
import { encodePortMessage } from './encode-port-message';

describe('encodePortMessage', () => {
  it('writes bytes as base64, wherever they sit in the message', () => {
    const message = {
      type: 'chunk',
      chunk: { seq: 3, bytes: new Uint8Array([0, 1, 2, 250, 255]) },
      list: [new Uint8Array([104, 105]), 'text', 7, null, true],
    };

    expect(encodePortMessage(message)).toEqual({
      type: 'chunk',
      chunk: { seq: 3, bytes: { $bytes: 'AAEC+v8=' } },
      list: [{ $bytes: 'aGk=' }, 'text', 7, null, true],
    });
  });

  it('survives JSON, and reads back as the same bytes', () => {
    const message = { chunk: { bytes: new Uint8Array([26, 69, 223, 163]), seq: 0 } };

    const received = decodePortMessage(JSON.parse(JSON.stringify(encodePortMessage(message))));

    expect(received).toEqual(message);
    expect(received).toHaveProperty(['chunk', 'bytes'], expect.any(Uint8Array));
  });

  it.each([
    { name: 'a Blob', value: new Blob(['x']) },
    { name: 'an ArrayBuffer', value: new ArrayBuffer(4) },
    { name: 'a typed array other than bytes', value: new Int16Array(2) },
  ])('refuses $name, which JSON would turn into {} without a word', ({ value }) => {
    expect(() => encodePortMessage({ chunk: { data: value } })).toThrow(
      'only Uint8Array bytes can cross a JSON port',
    );
  });

  it('leaves a message without bytes as it is', () => {
    const message = { type: 'snapshot', snapshot: { state: 'idle', tags: ['a'] } };

    expect(encodePortMessage(message)).toEqual(message);
  });
});
