import { describe, expect, it } from 'vitest';
import { claimExtensionStart, type SessionArea } from '@/lib/background/claim-extension-start';

/** A session storage area held in a map, as the browser's is in memory. */
function createSessionArea(items: Record<string, unknown> = {}) {
  const held = new Map(Object.entries(items));
  const area: SessionArea = {
    get: async (key) => (held.has(key) ? { [key]: held.get(key) } : {}),
    set: async (values) => {
      for (const [key, value] of Object.entries(values)) held.set(key, value);
    },
  };
  return { area, held };
}

describe('claimExtensionStart', () => {
  it("says yes at the extension's own start, when its session storage holds nothing yet", async () => {
    const { area } = createSessionArea();

    expect(await claimExtensionStart(area)).toBe(true);
  });

  it('says no at every later start of the background in the same session: a worker restart', async () => {
    const { area } = createSessionArea();
    await claimExtensionStart(area);

    expect(await claimExtensionStart(area)).toBe(false);
    expect(await claimExtensionStart(area)).toBe(false);
  });

  it('says yes again once the browser cleared the session storage: the extension turned off and on', async () => {
    const { area, held } = createSessionArea();
    await claimExtensionStart(area);
    held.clear();

    expect(await claimExtensionStart(area)).toBe(true);
  });

  it('takes a value it did not write for no mark', async () => {
    const { area } = createSessionArea({ 'zen-recorder:started': 'yes' });

    expect(await claimExtensionStart(area)).toBe(true);
  });
});
