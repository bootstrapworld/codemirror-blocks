// Run from the repo root: node packages/cm6-blocks/repro-codemirror-wrapped-gap-height/repro.test.mjs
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
  await page.waitForFunction(() => window.gapReproResults);
  console.log(`--- ${name}`);
  console.log(await page.locator("pre").textContent());
  const [control, ...wrong] = await page.evaluate(() => window.gapReproResults);
  reproduced &&=
    Math.abs(control.lineOff) < 0.5 && wrong.every((r) => r.lineOff > 0.5);
  await browser.close();
}
console.log(reproduced ? "REPRODUCED" : "NOT reproduced");
process.exit(reproduced ? 0 : 1);
