// Bare page, no editor code: press on text, drag to a gap, never release, close.
import { webkit } from "@playwright/test";
const variant = process.argv[2] || "drag";
const html = `<body style="font:16px monospace"><div id=a contenteditable style="width:400px;height:200px;border:1px solid">hello world<br>second line of text<br><br>after gap</div></body>`;
const b = await webkit.launch();
const hung = [];
for (let i = 0; i < Number(process.argv[3] || 20); i++) {
  const ctx = await b.newContext({ viewport: { width: 800, height: 600 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.mouse.move(30, 15);
  if (variant === "selected") {
    await p.mouse.down();
    await p.mouse.move(120, 15, { steps: 5 });
    await p.mouse.up();
    await p.mouse.move(60, 15);
  }
  await p.mouse.down();
  await p.mouse.move(200, 80, { steps: 8 });
  await p.mouse.move(220, 60, { steps: 4 });
  const r = await Promise.race([
    ctx.close().then(() => "ok"),
    new Promise((r) => setTimeout(() => r("HANG"), 10000)),
  ]);
  if (r === "HANG") hung.push(i);
}
console.log(variant, "hung:", hung.length, hung);
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 5000))]);
process.exit(0);
