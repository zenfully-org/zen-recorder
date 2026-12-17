import { describe, expect, it } from 'vitest';
import { findPropertyOwner } from './find-property-owner';

describe('findPropertyOwner', () => {
  const method = () => undefined;

  it('finds the prototype that holds a method, as a browser keeps one', () => {
    const prototype = { method };
    const instance: object = Object.create(Object.create(prototype));
    expect(findPropertyOwner(instance, 'method')).toBe(prototype);
  });

  it('finds the object itself when it holds the method, as one an earlier script put there', () => {
    const instance: object = Object.assign(Object.create({ method }), { method });
    expect(findPropertyOwner(instance, 'method')).toBe(instance);
  });

  it('gives the object itself when nothing in its chain holds the method', () => {
    const instance = {};
    expect(findPropertyOwner(instance, 'method')).toBe(instance);
    const bare: object = Object.create(null);
    expect(findPropertyOwner(bare, 'method')).toBe(bare);
  });
});
