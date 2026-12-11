/**
 * Prepares a bridge → background message for a `runtime.Port` that carries JSON only (Chrome's):
 * every `Uint8Array` becomes `{ $bytes: <base64> }`, which `decodePortMessage` reads back. Plain
 * objects and arrays are walked; anything else binary throws, since JSON would turn it into `{}`
 * and the background would get a chunk without its bytes. Synchronous on purpose: a page going
 * away runs no later task, and its last chunks are posted from `pagehide`.
 */
const isPlainObject = (value: object): boolean => {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

export function encodePortMessage(value: unknown): unknown {
  if (value instanceof Uint8Array) return { $bytes: value.toBase64() };
  if (Array.isArray(value)) return value.map(encodePortMessage);
  if (typeof value !== 'object' || value === null) return value;
  if (!isPlainObject(value)) throw new Error('only Uint8Array bytes can cross a JSON port');
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, encodePortMessage(entry)]),
  );
}
