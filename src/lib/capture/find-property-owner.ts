/**
 * The object that holds `key` itself: `object`, or the first of its prototypes that does. A browser
 * keeps a page API's methods on the prototype (`MediaDevices.prototype.getUserMedia`), and a hook
 * that patches one there leaves the chain as the page and other extensions expect it: a later patch
 * of the prototype wraps the hook. Defined on `object` instead, the hook would hide every later
 * patch of the prototype, and show the page a property no browser has. Gives `object` itself when
 * nothing in its chain holds `key`.
 */
export function findPropertyOwner(object: object, key: PropertyKey): object {
  for (
    let current: object | null = object;
    current !== null;
    current = Object.getPrototypeOf(current)
  ) {
    if (Object.hasOwn(current, key)) return current;
  }
  return object;
}
