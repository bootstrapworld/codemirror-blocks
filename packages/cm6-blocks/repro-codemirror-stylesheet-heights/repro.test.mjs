// Run from the repo root: node packages/cm6-blocks/repro-codemirror-stylesheet-heights/repro.test.mjs
import { chromium, webkit } from "playwright";
import * as esbuild from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const { outputFiles } = await esbuild.build({
  entryPoints: [path.join(dir, "repro.js")],
  bundle: true,
  format: "iife",
  write: false,
});

let reproduced = true;
for (const [name, type] of Object.entries({ chromium, webkit })) {
  const browser = await type.launch();
  const page = await browser.newPage();
  await page.setContent("<!doctype html><body></body>");
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.waitForFunction(() => window.measureReproResults);
  console.log(`--- ${name}`);
  console.log(await page.locator("pre").textContent());
  const results = await page.evaluate(() => window.measureReproResults);
  // only the stylesheet cases without the workaround are stale
  reproduced &&= results.every(
    (r) => r.errorPx >= 1 === (r.how === "stylesheet" && !r.forceFlag)
  );
  await browser.close();
}
console.log(reproduced ? "REPRODUCED" : "NOT reproduced");
process.exit(reproduced ? 0 : 1);
