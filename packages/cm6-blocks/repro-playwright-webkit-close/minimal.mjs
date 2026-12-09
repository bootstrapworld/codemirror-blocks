// Playwright WebKit: `context.close()` never returns. Smallest reproduction found (macOS 27.2.1, webkit-2388 and 2405).
//   npm run build:min --workspace=@bootstrapworld/cm6-blocks
//   node packages/cm6-blocks/repro-playwright-webkit-close/minimal.mjs [runs]
import { webkit } from "playwright-core";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const demo = path.join(here, "..", "demo");
const rec = JSON.parse(fs.readFileSync(path.join(here, "hang-seed-1681.json")));
const server = http.createServer((req, res) => {
  const name = path.basename(new URL(req.url, "http://x").pathname);
  const file = path.join(demo, name || "index.html");
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  if (name.endsWith(".js"))
    res.setHeader("content-type", "text/javascript; charset=utf-8");
  else res.setHeader("content-type", "text/html; charset=utf-8");
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/index.html?lang=javascript`;
const browser = await webkit.launch();
const runs = Number(process.argv[2] || 3);
let hangs = 0;
for (let i = 0; i < runs; i++) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 800 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => !!window.demo);
  await page.evaluate((r) => {
    window.demo.show(r.code, r.editor.reconcile, r.editor.anchors, r.editor);
  }, rec);
  const frames = () =>
    page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        )
    );
  await frames();
  const select = (at) =>
    page.evaluate((at) => {
      const { ed } = window.demo;
      ed.setMode("structured");
      ed.view.focus();
      const anchor = Math.floor(at * (ed.view.state.doc.length + 1));
      ed.view.dispatch({ selection: { anchor }, scrollIntoView: true });
    }, at);
  await select(0.5806505542714149);
  await page.keyboard.press("Shift");
  await frames();
  await page.setViewportSize({ width: 600, height: 568 });
  await frames();
  await page.waitForTimeout(60);
  await select(0.9475335453171283);
  // a DOM selection across lines, which CodeMirror then takes into its state
  await page.evaluate(() => {
    const lines = [
      ...window.demo.ed.view.contentDOM.querySelectorAll(".cm-line"),
    ];
    const text = (e) =>
      document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode();
    const some = lines.filter(text);
    const from = some.find((l) => l.textContent.startsWith("  function n"));
    const to = some
      .slice(some.indexOf(from) + 1)
      .find((l) => l.textContent === "  }");
    const s = getSelection();
    s.collapse(text(from), 22);
    s.extend(text(to), 3);
    // (the delay matters: without it the close returns)
    const t = performance.now();
    while (performance.now() - t < 300);
  });
  await frames();
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const closed = await Promise.race([
    context.close().then(() => true),
    new Promise((r) => setTimeout(() => r(false), 4000)),
  ]);
  if (!closed) hangs++;
}
console.log(`context.close() hung in ${hangs} of ${runs} runs`);
process.exit(0);
