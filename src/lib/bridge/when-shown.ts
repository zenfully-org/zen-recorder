/**
 * What `whenShown` reads of a document. `prerendering` is optional: Firefox prerenders no page and
 * does not define it, and TypeScript's DOM types do not list it yet.
 */
export interface ShownDocument {
  readonly prerendering?: boolean;
  addEventListener(type: 'prerenderingchange', listener: () => void, options: { once: true }): void;
}

/**
 * Resolves once the browser shows the document: at once, unless Chrome is prerendering it (a page
 * it expects the person to open next, from the address bar's prediction or a site's speculation
 * rules), and then when the person opens it (`prerenderingchange`,
 * https://wicg.github.io/nav-speculation/prerendering.html#document-prerendering).
 */
export function whenShown(document: ShownDocument): Promise<void> {
  if (document.prerendering !== true) return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('prerenderingchange', () => resolve(), { once: true });
  });
}
