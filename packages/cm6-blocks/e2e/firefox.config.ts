import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/*
 * The browser tests in Firefox, which is not a browser we test on every push: a weekly workflow runs them (.github/workflows/firefox.yml), and
 * `npm run test:firefox` does here (first: npx playwright install firefox).
 */
export default defineConfig({
  ...base,
  testIgnore: [
    base.testIgnore as RegExp,
    // these drive Chromium by its own protocol (a finger's drag, the accessibility tree), or a phone, which Playwright's Firefox cannot be
    /(a11y|touch|touch-toolbar)\.e2e\.ts/,
    // these start the browsers they are about themselves
    /(shadow-root|two-editors|soak-regressions)\.e2e\.ts/,
  ],
  use: {
    ...base.use,
    browserName: "firefox",
    launchOptions: {
      firefoxUserPrefs: {
        // (a page may read and write the clipboard without a question, what `grantPermissions` does in Chromium)
        "dom.events.testing.asyncClipboard": true,
      },
    },
  },
});
