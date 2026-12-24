/*
 * What the specs import instead of "@playwright/test". It is Playwright's own `test` unless CMB6_COVERAGE is set; then each test hands over what
 * the instrumented demo bundle (scripts/build-coverage.js) counted, and each worker writes the sum to .coverage/e2e/, for
 * scripts/merge-coverage.js to add to jest's.
 */
import * as fs from "fs";
import * as path from "path";
import { test as base, type Page } from "@playwright/test";
import { createCoverageMap, type CoverageMap } from "istanbul-lib-coverage";

export * from "@playwright/test";

const OUT = path.join(__dirname, "../../../.coverage/e2e");

/** add to `map` what the page's document has counted so far */
async function collect(page: Page, map: CoverageMap): Promise<void> {
  const json = await page
    .evaluate(() =>
      JSON.stringify(
        (window as unknown as { __coverage__?: unknown }).__coverage__ ?? null
      )
    )
    .catch(() => "null"); // (a page that is closed, or between two documents, has nothing to give)
  const data = JSON.parse(json);
  if (data) map.merge(data);
}

/** the counters go with their document: take them before the page leaves it */
function watch(page: Page, map: CoverageMap): void {
  for (const name of ["goto", "reload", "close"] as const) {
    const real = (page[name] as (...a: unknown[]) => Promise<unknown>).bind(
      page
    );
    Object.assign(page, {
      [name]: async (...args: unknown[]) => {
        await collect(page, map);
        return real(...args);
      },
    });
  }
}

/** Firefox does not know the clipboard's permissions, and refuses to grant them: firefox.config.ts lets the page at it instead */
const granting = base.extend({
  context: async ({ context, browserName }, use) => {
    if (browserName === "firefox") {
      const grant = context.grantPermissions.bind(context);
      context.grantPermissions = (names, options) =>
        grant(
          names.filter((n) => !n.startsWith("clipboard-")),
          options
        );
    }
    await use(context);
  },
});

const counted = granting.extend<object, { coverage: CoverageMap }>({
  coverage: [
    // (Playwright reads what a fixture needs from the pattern of its first argument: none)
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, worker) => {
      const map = createCoverageMap({});
      await use(map);
      fs.mkdirSync(OUT, { recursive: true });
      fs.writeFileSync(
        path.join(OUT, `worker-${worker.workerIndex}.json`),
        JSON.stringify(map)
      );
    },
    { scope: "worker" },
  ],
  context: async ({ context, coverage }, use) => {
    context.on("page", (page) => watch(page, coverage));
    await use(context);
    for (const page of context.pages()) await collect(page, coverage);
  },
});

export const test: typeof base = process.env.CMB6_COVERAGE
  ? (counted as typeof base)
  : granting;
