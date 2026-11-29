// On the demo page (serve it: CMB6_PORT=8415 node e2e/serve.js): press on a given kind of target, drag to a gap, release or not, close.
import { webkit } from "@playwright/test";
const [variant = "text", n = "20", rel = "norelease"] = process.argv.slice(2);
const b = await webkit.launch();
const res = [];
for (let i = 0; i < Number(n); i++) {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } });
  const p = await ctx.newPage();
  await p.goto("http://127.0.0.1:8415/index.html");
  await p.waitForSelector(".cm-content .blocks-node");
  const pt = await p.evaluate((variant) => {
    const lines = [...document.querySelectorAll(".cm-line")];
    const l = lines[Math.min(2, lines.length - 1)].getBoundingClientRect();
    if (variant === "text") return { x: l.right - 6, y: l.top + 8 }; // past the blocks, on the line
    const nd = document
      .querySelector(".cm-content .blocks-node")
      .getBoundingClientRect();
    return { x: nd.left + 6, y: nd.top + 8 };
  }, variant);
  const gap = await p.evaluate(() => {
    const g =
      [...document.querySelectorAll(".cm-content .blocks-gap")][1] ||
      document.querySelector(".cm-content");
    const r = g.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await p.mouse.move(pt.x, pt.y);
  await p.mouse.down();
  await p.mouse.move(pt.x + 6, pt.y + 6, { steps: 3 });
  await p.mouse.move(gap.x, gap.y, { steps: 8 });
  if (rel === "release") await p.mouse.up();
  const t = Date.now();
  const r = await Promise.race([
    ctx.close().then(() => "ok"),
    new Promise((r) => setTimeout(() => r("HANG"), 10000)),
  ]);
  res.push(r === "ok" ? Date.now() - t : "HANG");
}
console.log(variant, rel, "closes (ms):", res.join(" "));
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
