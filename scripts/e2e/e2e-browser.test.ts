// @vitest-environment node
/** The browser an end-to-end run builds for and drives, from `E2E_BROWSER`. */
import { e2eBrowser } from './e2e-browser';

describe('e2eBrowser', () => {
  it.each([
    { name: 'Firefox when the variable is unset', value: undefined, browser: 'firefox' },
    { name: 'Firefox when it is empty', value: '', browser: 'firefox' },
    { name: 'Firefox by name', value: 'firefox', browser: 'firefox' },
    { name: 'Chrome by name', value: 'chrome', browser: 'chrome' },
  ])('is $name', ({ value, browser }) => {
    expect(e2eBrowser({ E2E_BROWSER: value })).toBe(browser);
  });

  it('refuses another value, naming the ones it takes', () => {
    expect(() => e2eBrowser({ E2E_BROWSER: 'safari' })).toThrow(
      'E2E_BROWSER must be "firefox" or "chrome", not "safari"',
    );
  });
});
