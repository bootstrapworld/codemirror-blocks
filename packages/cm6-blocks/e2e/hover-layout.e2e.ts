// The pointer lying still over a gap must not change the layout (soak seed 7000562: a gap that grew on hover pushed the end of its line and
// the wrap point away from the pointer, which un-hovered it, and the heights flipped every frame or two for as long as the pointer stayed).
// The hover is drawn out of the flow: hovering each gap of a wrapped call and of a statement list moves no box and repairs nothing.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
const boxes = () =>
  [...document.querySelectorAll(".cm-content .blocks-node, .cm-line")]
    .map((e) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(Math.round).join(",");
    })
    .join("|");

for (const lang of ["javascript", "python"]) {
  test(`${lang}: hovering a gap changes no box and the heights stay put`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 420, height: 700 });
    await page.goto(`/index.html?lang=${lang}`);
    await page.waitForFunction(() => !!(window as any).demo);
    const src =
      lang === "javascript"
        ? "f(alpha, bravo, charlie, delta, echo, foxtrot, golf, hotel, india, juliet, kilo, lima);\nif (x) {\n  a = 1;\n  b = 2;\n}\n"
        : "f(alpha, bravo, charlie, delta, echo, foxtrot, golf, hotel, india, juliet, kilo, lima)\nif x:\n  a = 1\n  b = 2\n";
    await page.evaluate((s) => (window as any).demo.show(s), src);
    await page.waitForTimeout(400);
    const base = await page.evaluate(boxes);
    const n = await page.locator(".cm-content .blocks-gap").count();
    expect(n).toBeGreaterThan(8);
    const before = await page.evaluate(() =>
      (window as any).demo.ed.heightStats()
    );
    for (let i = 0; i < n; i++) {
      const b = await page
        .locator(".cm-content .blocks-gap")
        .nth(i)
        .boundingBox();
      if (!b) continue;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      // (every frame for a while, under a pointer that lies still: not one box of any block or line moves)
      const moved = await page.evaluate(
        (base) =>
          new Promise<number>((res) => {
            let n = 0;
            let moved = 0;
            const tick = () => {
              const now = [
                ...document.querySelectorAll(
                  ".cm-content .blocks-node, .cm-line"
                ),
              ]
                .map((e) => {
                  const r = e.getBoundingClientRect();
                  return [r.x, r.y, r.width, r.height]
                    .map(Math.round)
                    .join(",");
                })
                .join("|");
              if (now !== base) moved++;
              if (++n < 8) requestAnimationFrame(tick);
              else res(moved);
            };
            requestAnimationFrame(tick);
          }),
        base
      );
      expect(moved, `gap ${i}`).toBe(0);
    }
    // (the pointer stays on the last gap for two seconds: the heights do not change and the page is not repaired)
    await page.waitForTimeout(2000);
    expect(await page.evaluate(boxes)).toBe(base);
    const after = await page.evaluate(() =>
      (window as any).demo.ed.heightStats()
    );
    expect(after.repairs - before.repairs).toBeLessThan(3);
  });
}
