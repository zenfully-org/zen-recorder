/**
 * Reads a message `encodePortMessage` wrote: every `{ $bytes: <base64> }` becomes a `Uint8Array`
 * again. Anything else is left as it is, for the message's parser to accept or refuse.
 */
const isBytesMark = (value: object): value is { $bytes: string } => {
  const keys = Object.keys(value);
  return (
    keys.length === 1 && keys[0] === '$bytes' && typeof Reflect.get(value, '$bytes') === 'string'
  );
};

const fromBase64 = (text: string): Uint8Array | null => {
  try {
    return Uint8Array.fromBase64(text);
  } catch {
    return null;
  }
};

export function decodePortMessage(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodePortMessage);
  if (typeof value !== 'object' || value === null) return value;
  if (isBytesMark(value)) return fromBase64(value.$bytes) ?? value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, decodePortMessage(entry)]),
  );
}
