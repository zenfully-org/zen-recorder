/**
 * Chrome's way to hand the status card's closed shadow root to a fake meeting page
 * (`window.__zenRecorderCard`, read by the fixture's `cardRoot()`). Firefox's test build does it
 * from the content script through `wrappedJSObject`; Chrome gives a content script no way to hand
 * the page a DOM object, so the run does it over the DevTools protocol, which sees closed roots.
 *
 * A watcher in the page calls a binding whenever a new card host joins the document; the run then
 * resolves that host's shadow root in the page's world and sets it on the page's window. The card
 * shows nothing to click before its first update, which comes after it is mounted, so the few
 * milliseconds this takes are never seen by a scenario.
 *
 * A frame on another site than its page (Zoom Events' session frame) runs in a process of its own,
 * a DevTools target of its own that a tab's session does not reach: the run watches each such
 * frame the same way.
 */
import type { CDPSession, Page, Target } from 'puppeteer';
import { z } from 'zod';

const BINDING = '__zenRecorderCardMounted';
const CARD = 'zen-recorder-overlay';

/** Calls the binding for every new card host, and once for one already there. */
const WATCHER = `(() => {
  if (window.__zenRecorderCardWatch) return;
  window.__zenRecorderCardWatch = true;
  const tell = () => { try { window.${BINDING}(''); } catch {} };
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node.localName === '${CARD}') return tell();
    }
  }).observe(document, { childList: true, subtree: true });
  if (document.querySelector('${CARD}')) tell();
})();`;

const HAND_OVER = `function () {
  Object.defineProperty(window, '__zenRecorderCard', { value: this, configurable: true });
}`;

const objectSchema = z.object({ result: z.object({ objectId: z.string().optional() }) });
const describedSchema = z.object({
  node: z.object({
    shadowRoots: z.array(z.object({ backendNodeId: z.number() })).optional(),
  }),
});
const resolvedSchema = z.object({ object: z.object({ objectId: z.string().optional() }) });
const bindingSchema = z.object({ name: z.string(), executionContextId: z.number() });

/** Sets the shadow root of the card in the context `contextId` on that context's window. */
async function handOver(session: CDPSession, contextId: number): Promise<void> {
  const host = objectSchema.parse(
    await session.send('Runtime.evaluate', {
      expression: `[...document.querySelectorAll('${CARD}')].at(-1) ?? null`,
      contextId,
    }),
  ).result.objectId;
  if (!host) return;
  const described = describedSchema.parse(
    await session.send('DOM.describeNode', { objectId: host, depth: 1, pierce: true }),
  );
  const shadow = described.node.shadowRoots?.[0];
  if (!shadow) return;
  const root = resolvedSchema.parse(
    await session.send('DOM.resolveNode', {
      backendNodeId: shadow.backendNodeId,
      executionContextId: contextId,
    }),
  ).object.objectId;
  if (!root) return;
  await session.send('Runtime.callFunctionOn', { objectId: root, functionDeclaration: HAND_OVER });
}

/** Watches one target (a tab, or a frame in a process of its own) for card hosts, in every document it loads from now on. */
async function watchCards(session: CDPSession): Promise<void> {
  session.on('Runtime.bindingCalled', (event) => {
    const call = bindingSchema.safeParse(event);
    if (!call.success || call.data.name !== BINDING) return;
    handOver(session, call.data.executionContextId).catch(() => undefined);
  });
  // Sent together, so they reach the browser before a navigation the scenario starts next. The
  // page runs this session's new-document script only while the session has the Page domain on.
  await Promise.all([
    session.send('Page.enable'),
    session.send('Runtime.enable'),
    session.send('Runtime.addBinding', { name: BINDING }),
    session.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCHER }),
    session.send('Runtime.evaluate', { expression: WATCHER }),
  ]);
}

/** The session each page's card is watched through, so that one page can do without it. */
const watches = new WeakMap<Page, CDPSession>();
/** True while a scenario wants no session attached to the pages and frames made meanwhile. */
let handingOver = true;

/** Watches one page (a tab) for card hosts, in every document it loads from now on. */
export async function handCardOver(page: Page): Promise<void> {
  const session = await page.createCDPSession();
  watches.set(page, session);
  await watchCards(session);
}

/**
 * Runs `run` with no DevTools session attached straight to `page`, nor to the pages and frames
 * made meanwhile, then watches `page` again. Chrome prerenders nothing a page asks for while such
 * a session is attached to it (`IsPrerenderAllowed` in Chromium's
 * `content/browser/devtools/devtools_instrumentation.cc`: only sessions that go through the tab
 * leave it on), and the card's watch is one. The page's card cannot be read meanwhile.
 */
export async function withoutCardHandOver<T>(page: Page, run: () => Promise<T>): Promise<T> {
  handingOver = false;
  await watches.get(page)?.detach();
  watches.delete(page);
  try {
    return await run();
  } finally {
    handingOver = true;
    await handCardOver(page);
  }
}

/**
 * Watches a target Puppeteer calls `other`: a frame in a process of its own, or a worker, which
 * has no Page domain and is let go.
 */
async function watchFrameTarget(target: Target): Promise<void> {
  const session = await target.createCDPSession();
  await watchCards(session).catch(() => session.detach());
}

/** Watches every tab the browser opens, and every frame it runs in a process of its own. */
export function handCardsOverInEveryTab(browser: {
  on(event: 'targetcreated', handler: (target: Target) => void): unknown;
}): void {
  browser.on('targetcreated', (target) => {
    if (!handingOver) return;
    if (target.type() === 'other') {
      watchFrameTarget(target).catch(() => undefined);
      return;
    }
    if (target.type() !== 'page') return;
    target
      .page()
      .then((page) => (page ? handCardOver(page) : undefined))
      .catch(() => undefined);
  });
}
