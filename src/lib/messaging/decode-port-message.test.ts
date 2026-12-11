/** The background's side of `encodePortMessage`: base64 marks become bytes again. */
import { decodePortMessage } from './decode-port-message';

describe('decodePortMessage', () => {
  it('turns every base64 mark back into bytes, wherever it sits', () => {
    const decoded = decodePortMessage({
      chunk: { bytes: { $bytes: 'AAEC+v8=' } },
      list: [{ $bytes: 'aGk=' }, 'text'],
    });

    expect(decoded).toEqual({
      chunk: { bytes: new Uint8Array([0, 1, 2, 250, 255]) },
      list: [new Uint8Array([104, 105]), 'text'],
    });
  });

  it.each([
    { name: 'a mark with another key beside it', value: { $bytes: 'aGk=', more: 1 } },
    { name: 'a mark whose value is not a string', value: { $bytes: 5 } },
    { name: 'a primitive', value: 'aGk=' },
    { name: 'null', value: null },
  ])('leaves $name alone', ({ value }) => {
    expect(decodePortMessage(value)).toEqual(value);
  });

  it('leaves text that is not base64 for the parser to refuse, without throwing', () => {
    expect(decodePortMessage({ bytes: { $bytes: '%%%' } })).toEqual({ bytes: { $bytes: '%%%' } });
  });
});
