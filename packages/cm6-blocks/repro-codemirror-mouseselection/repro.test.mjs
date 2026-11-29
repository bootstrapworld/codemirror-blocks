// Run from the repo root: node packages/cm6-blocks/repro-codemirror-mouseselection/repro.test.mjs
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import path from "node:path";

const file = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "repro.html"
);
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e));
await page.goto("file://" + file);

const box = await page.locator("#chip").boundingBox();
const x = box.x + box.width / 2,
  y = box.y + box.height / 2;
await page.mouse.move(x, y);
await page.mouse.down(); // MouseSelection starts, snapshots atoms
await page.evaluate(() => window.deleteChunk()); // external change while the button is down
await page.mouse.move(x + 60, y, { steps: 4 }); // select() uses the stale atoms
await page.mouse.up();
const len = await page.evaluate(() => window.view.state.doc.length);
await browser.close();

const hit = errors.find((e) =>
  /Selection points outside of document/.test(e.message)
);
console.log("doc length after the edit:", len);
if (!hit) {
  console.log(
    "NOT reproduced; errors:",
    errors.map((e) => e.message)
  );
  process.exit(1);
}
console.log("REPRODUCED:", hit.message);
console.log(hit.stack.split("\n").slice(0, 10).join("\n"));
