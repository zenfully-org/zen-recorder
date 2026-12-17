/**
 * Test builds only: the extension's own pages (the popup's and the Options page) answer the
 * background's page probes (`create-popup-probes.ts`) by running them against their own window.
 * The test browser may not open or drive these pages, and a Chrome service worker cannot reach
 * their windows either (it has no `extension.getViews`), so the background opens the page in a
 * tab and asks it with `runtime.sendMessage`. A probe clicks with `element.click()` and reads the
 * DOM. React handles such a click, but it is not the person's input: the page has no user
 * activation, so the browser refuses it a clipboard write or a permission request, as it does once
 * a real click's activation has expired. The page calls it behind
 * `import.meta.env.WXT_E2E === '1'`, so a release build leaves it out. Covered by the e2e run.
 */
import { z } from 'zod';
import { browser } from '#imports';

/** Calls `read` every 250 ms until it returns something, at most `attempts` times. */
async function poll<T>(read: () => T | null, attempts: number): Promise<T | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const value = read();
    if (value !== null) return value;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

const textOf = (element: Element | null | undefined): string => element?.textContent?.trim() ?? '';

/** What a rejection says. */
const describeReason = (reason: unknown): string =>
  typeof reason === 'object' && reason !== null && 'message' in reason
    ? String(reason.message)
    : String(reason);

/** Collects what the page leaves unhandled from now on. */
function watchRejections(view: Window): string[] {
  const unhandled: string[] = [];
  view.addEventListener('unhandledrejection', (event) => {
    unhandled.push(describeReason(event.reason));
  });
  return unhandled;
}

/** The meeting tabs' cards: the first section's `<div>` children, in the background's tab order. */
const tabCards = (view: Window): Element[] =>
  Array.from(view.document.querySelectorAll('main > section:first-of-type > div'));

/**
 * Clicks `label` in the newest recording's row (or nothing, with null), and returns the row's
 * text, its buttons and the failure the row shows within 3 s of the click, or an empty one.
 */
async function pressRecordingButton(view: Window, label: string | null): Promise<unknown> {
  const row = await poll(() => view.document.querySelector('li'), 40);
  if (!row) return { error: 'the popup listed no recording' };
  const text = row.textContent ?? '';
  const buttons = Array.from(row.querySelectorAll('button'));
  const button = buttons.find((candidate) => textOf(candidate) === label);
  button?.click();
  const failure = button
    ? await poll(() => textOf(row.querySelector('[role="alert"]')) || null, 12)
    : null;
  return { text, buttons: buttons.map(textOf), failure: failure ?? '', marks: marksOf(row) };
}

/**
 * The marks inside `root` that say what they mean on hover (`title`): their text, and whether they
 * draw an icon of the extension's own (an `svg`) rather than characters of a font.
 */
function marksOf(root: Element): { title: string; text: string; icon: boolean }[] {
  return Array.from(root.querySelectorAll('span[title]'), (mark) => ({
    title: mark.getAttribute('title') ?? '',
    text: mark.textContent ?? '',
    icon: mark.querySelector('svg') !== null,
  }));
}

/** Each card's text once the popup shows one, and the marks of all of them. */
async function readCards(view: Window): Promise<unknown> {
  const cards = await poll(() => {
    const found = Array.from(view.document.querySelectorAll('[data-slot="card"]'));
    return found.length > 0 ? found : null;
  }, 40);
  return {
    cards: (cards ?? []).map((card) => card.textContent ?? ''),
    marks: (cards ?? []).flatMap(marksOf),
  };
}

/** Presses Grant access in the banner, and returns what the banner says within 3 s. */
async function pressGrantAccess(view: Window): Promise<unknown> {
  const button = await poll(
    () =>
      Array.from(view.document.querySelectorAll('button')).find(
        (candidate) => textOf(candidate) === 'Grant access',
      ) ?? null,
    40,
  );
  if (!button) return { error: 'the popup shows no Grant access' };
  const unhandled = watchRejections(view);
  const banner = button.parentElement;
  button.click();
  const failure = await poll(() => textOf(banner?.querySelector('[role="alert"]')) || null, 12);
  return { failure: failure ?? '', rejections: unhandled };
}

/** The lines of the Options page's footer, once the page shows its title. */
async function readFooter(view: Window): Promise<unknown> {
  const footer = await poll(
    () => (view.document.querySelector('main h1') ? view.document.querySelector('footer') : null),
    40,
  );
  return { footer: footer ? Array.from(footer.children, (line) => line.textContent ?? '') : null };
}

/**
 * The popup's heading, once it shows: the lines its words take (its text boxes' distinct tops), the
 * rows its header lays the heading and the buttons out in (their distinct middles), and by how many
 * pixels its header row is wider than the popup leaves it.
 */
async function readHeader(view: Window): Promise<unknown> {
  const heading = await poll(() => view.document.querySelector('header h1'), 40);
  const header = heading?.parentElement;
  if (!heading || !header) return { error: 'the popup shows no heading' };
  const words = view.document.createRange();
  words.selectNodeContents(heading);
  const tops = new Set(Array.from(words.getClientRects(), (box) => Math.round(box.top)));
  const middles = new Set(
    Array.from(header.children, (child) => {
      const box = child.getBoundingClientRect();
      return Math.round(box.top + box.height / 2);
    }),
  );
  return {
    heading: textOf(heading),
    lines: tops.size,
    rows: middles.size,
    overflow: header.scrollWidth - header.clientWidth,
  };
}

/** The text of the elements an `aria-labelledby` or `aria-describedby` attribute names. */
function textOfIds(view: Window, ids: string | null): string {
  return (ids ?? '')
    .split(/\s+/)
    .flatMap((id) => {
      const named = id ? view.document.getElementById(id) : null;
      return named ? [textOf(named)] : [];
    })
    .join(' ');
}

/** A control's accessible name, as far as the page's own attributes and labels give one. */
function nameOf(view: Window, control: Element): string {
  if (control.hasAttribute('aria-labelledby')) {
    return textOfIds(view, control.getAttribute('aria-labelledby'));
  }
  const label = control.getAttribute('aria-label');
  if (label) return label;
  // Only a labelable element (a button, an input) has `labels`; the page's own realm owns it.
  const labels =
    control instanceof HTMLButtonElement || control instanceof HTMLInputElement
      ? Array.from(control.labels ?? [], textOf)
      : [];
  return labels.join(' ');
}

/**
 * Every control of the Settings page, once it shows its switches: its role, the name a screen
 * reader gives it (its label) and its description.
 */
async function readControlNames(view: Window): Promise<unknown> {
  await poll(() => view.document.querySelector('[data-slot="switch"]'), 40);
  const controls = Array.from(
    view.document.querySelectorAll('[role="switch"], [role="combobox"], input, textarea, select'),
  ).filter(
    (control) =>
      !control.closest('[aria-hidden="true"]') && control.getAttribute('type') !== 'hidden',
  );
  return {
    controls: controls.map((control) => ({
      role: control.getAttribute('role') ?? control.tagName.toLowerCase(),
      name: nameOf(view, control),
      description: textOfIds(view, control.getAttribute('aria-describedby')),
    })),
  };
}

/** The width of `count` characters (`ch`) in `element`'s font, measured inside it. */
function charactersWide(view: Window, element: Element, count: number): number {
  const ruler = view.document.createElement('span');
  ruler.style.cssText = `position: absolute; visibility: hidden; display: inline-block; width: ${count}ch`;
  element.append(ruler);
  const width = ruler.offsetWidth;
  ruler.remove();
  return width;
}

/**
 * Every text the popup cuts with an ellipsis, once it shows a meeting card and a recording: how
 * wide it is shown and how wide it is whole, with the width of 10 characters in its font, and the
 * page's root font size (the browser's default font size).
 */
async function readCutText(view: Window): Promise<unknown> {
  const main = await poll(() => {
    const found = view.document.querySelector('main');
    return found?.querySelector('[data-slot="card"]') && found.querySelector('li') ? found : null;
  }, 40);
  if (!main) return { error: 'the popup shows no meeting card and no recording' };
  const cut = Array.from(main.querySelectorAll('*')).filter(
    (element) => view.getComputedStyle(element).textOverflow === 'ellipsis',
  );
  return {
    fontSize: view.getComputedStyle(view.document.documentElement).fontSize,
    texts: cut.map((element) => ({
      text: textOf(element),
      shown: element.clientWidth,
      whole: element.scrollWidth,
      tenCharacters: charactersWide(view, element, 10),
    })),
  };
}

/** The text of the Options page, once it shows its title. */
async function readText(view: Window): Promise<unknown> {
  const main = await poll(
    () => (view.document.querySelector('main h1') ? view.document.querySelector('main') : null),
    40,
  );
  return { text: main?.textContent ?? null };
}

/**
 * The sRGB of a CSS colour as `view` paints it (system colours and `oklch` included), alpha last,
 * from a pixel of a canvas filled with it.
 */
function paintedColour(view: Window, colour: string): number[] {
  const context = view.document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true });
  if (!context) return [];
  context.fillStyle = colour;
  context.fillRect(0, 0, 1, 1);
  return Array.from(context.getImageData(0, 0, 1, 1).data);
}

/**
 * Every switch of the Options page once it shows them: whether it is on, and the colours of its
 * track, its border and its thumb as painted, with whether the page is in forced colors (a
 * contrast theme).
 */
async function readSwitches(view: Window): Promise<unknown> {
  const tracks = await poll(() => {
    const found = Array.from(view.document.querySelectorAll('[data-slot="switch"]'));
    return found.length > 0 ? found : null;
  }, 40);
  return {
    forcedColors: view.matchMedia('(forced-colors: active)').matches,
    switches: (tracks ?? []).map((track) => {
      const style = view.getComputedStyle(track);
      const thumb = track.querySelector('[data-slot="switch-thumb"]');
      return {
        row: textOf(track.parentElement?.querySelector('label')),
        checked: track.getAttribute('data-state') === 'checked',
        track: paintedColour(view, style.backgroundColor),
        border: paintedColour(view, style.borderTopColor),
        thumb: thumb ? paintedColour(view, view.getComputedStyle(thumb).backgroundColor) : [],
      };
    }),
  };
}

/**
 * Once the popup shows a card for every meeting tab, stops its refresh timers, so its cards stay
 * as they were: a click on one then comes before the next refresh would. From then on, `seen`
 * holds the rejections the popup leaves unhandled.
 */
async function freezePopup(
  view: Window,
  count: number,
  seen: { rejections: string[] },
): Promise<unknown> {
  const shown = await poll(() => (tabCards(view).length === count ? true : null), 40);
  if (!shown) return { error: 'the popup showed no card for every meeting tab' };
  const last = view.setTimeout(() => undefined, 0);
  for (let id = 1; id <= last; id++) view.clearInterval(id);
  seen.rejections = watchRejections(view);
  return { cards: count };
}

/** Presses the button of the frozen popup's card `index`, and reads the failure it shows. */
async function pressTabCard(view: Window, index: number, rejections: string[]): Promise<unknown> {
  const button = tabCards(view)[index]?.querySelector('button');
  if (!button) return { error: 'the lost tab has no card with a button' };
  button.click();
  const failure = await poll(
    () =>
      textOf(view.document.querySelector('main > section:first-of-type > [role="alert"]')) || null,
    12,
  );
  return { button: textOf(button), failure: failure ?? '', rejections };
}

/** Presses the popup's Diagnostics button, and reads what it says then. */
async function pressDiagnostics(view: Window, rejections: string[]): Promise<unknown> {
  const header = view.document.querySelector('header');
  const button = Array.from(header?.querySelectorAll('button') ?? []).find(
    (candidate) => textOf(candidate) === 'Diagnostics',
  );
  if (!button) return { error: 'the popup has no Diagnostics button' };
  button.click();
  const failure = await poll(
    () =>
      textOf(button) === 'Copied'
        ? ''
        : textOf(view.document.querySelector('main > [role="alert"]')) || null,
    12,
  );
  return { label: textOf(button), failure: failure ?? '', rejections };
}

/** Answers the page probes of the background's popup probes, in the page `view`. */
export function servePageProbes(view: Window): void {
  // Built here, not when the module loads: nothing of this module runs in a build that never
  // calls it, so the bundler can leave all of it out.
  const requestSchema = z.discriminatedUnion('pageProbe', [
    z.object({ pageProbe: z.literal('cards') }),
    z.object({ pageProbe: z.literal('recording-row'), label: z.string().nullable() }),
    z.object({ pageProbe: z.literal('grant-access') }),
    z.object({ pageProbe: z.literal('freeze'), count: z.number().int().positive() }),
    z.object({ pageProbe: z.literal('press-card'), index: z.number().int().nonnegative() }),
    z.object({ pageProbe: z.literal('press-diagnostics') }),
    z.object({ pageProbe: z.literal('footer') }),
    z.object({ pageProbe: z.literal('text') }),
    z.object({ pageProbe: z.literal('header') }),
    z.object({ pageProbe: z.literal('switches') }),
    z.object({ pageProbe: z.literal('cut-text') }),
    z.object({ pageProbe: z.literal('control-names') }),
  ]);
  // The probes that read or press something in the page and take nothing else.
  const readers = {
    cards: readCards,
    'grant-access': pressGrantAccess,
    footer: readFooter,
    text: readText,
    header: readHeader,
    switches: readSwitches,
    'cut-text': readCutText,
    'control-names': readControlNames,
  } satisfies Record<string, (page: Window) => Promise<unknown>>;
  const messageSchema = z.object({ page: z.string(), probe: requestSchema });
  const seen: { rejections: string[] } = { rejections: [] };

  const run = async (request: z.infer<typeof requestSchema>): Promise<unknown> => {
    switch (request.pageProbe) {
      case 'recording-row':
        return pressRecordingButton(view, request.label);
      case 'freeze':
        return freezePopup(view, request.count, seen);
      case 'press-card':
        return pressTabCard(view, request.index, seen.rejections);
      case 'press-diagnostics':
        return pressDiagnostics(view, seen.rejections);
      default:
        return readers[request.pageProbe](view);
    }
  };

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    const parsed = messageSchema.safeParse(message);
    if (!parsed.success || !view.location.pathname.endsWith(`/${parsed.data.page}.html`)) {
      return undefined;
    }
    void run(parsed.data.probe)
      .catch((error: unknown) => ({ error: describeReason(error) }))
      .then(sendResponse);
    return true;
  });
}
