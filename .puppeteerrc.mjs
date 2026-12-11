// Puppeteer: never download Chrome at install. The e2e run drives the Firefox of
// `pnpm setup:firefox` (or E2E_FIREFOX), and with E2E_BROWSER=chrome the Chrome for Testing that
// `pnpm setup:chrome` downloads, the version this Puppeteer pins (or E2E_CHROME).
export default { skipDownload: true };
