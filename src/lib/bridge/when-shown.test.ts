import { describe, expect, it } from 'vitest';
import { type ShownDocument, whenShown } from './when-shown';

/** A document as Chrome hands it to a content script, prerendered or not. */
function fakeDocument(prerendering: boolean | undefined) {
  const listeners: { type: string; listener: () => void; once: boolean }[] = [];
  const document: ShownDocument = {
    ...(prerendering === undefined ? {} : { prerendering }),
    addEventListener: (type, listener, options) => {
      listeners.push({ type, listener, once: options.once });
    },
  };
  /** The browser shows the page: Chrome activates the prerendered page. */
  const activate = (): void => {
    for (const { type, listener } of listeners) if (type === 'prerenderingchange') listener();
  };
  return { document, listeners, activate };
}

const settled = async (promise: Promise<void>): Promise<boolean> => {
  let done = false;
  void promise.then(() => {
    done = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
};

describe('whenShown', () => {
  it.each([
    {
      name: 'a browser that never prerenders (Firefox defines no document.prerendering)',
      prerendering: undefined,
    },
    { name: 'a page shown from the start', prerendering: false },
  ])('resolves at once for $name', async ({ prerendering }) => {
    const { document, listeners } = fakeDocument(prerendering);
    expect(await settled(whenShown(document))).toBe(true);
    expect(listeners).toEqual([]);
  });

  it('waits for the activation of a page the browser prerenders', async () => {
    const { document, listeners, activate } = fakeDocument(true);
    const shown = whenShown(document);
    expect(await settled(shown)).toBe(false);
    expect(listeners).toMatchObject([{ type: 'prerenderingchange', once: true }]);
    activate();
    expect(await settled(shown)).toBe(true);
  });
});
