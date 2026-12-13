// The words of a template string are in the gaps between its holes (`pieces`): each must be as wide as its words, not as a drop gap,
// or they are drawn over each other. JavaScript has no sheet of its own for them; Python's look does.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */

for (const [lang, source] of [
  ["javascript", "const s = `hi ${name}, you have ${n} items`;\n"],
  ["python", 's = f"hi {name}, you have {n} items"\n'],
]) {
  test(`${lang}: the pieces of a template string do not overlap`, async ({
    page,
  }) => {
    await page.goto(`/index.html?lang=${lang}`);
    await page.evaluate((s) => (window as any).demo.show(s), source);
    await page.waitForSelector(".cm-content .blocks-template");
    const parts = await page.$$eval(
      ".blocks-template .blocks-args > *",
      (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            left: r.left,
            right: r.right,
            fits: el.scrollWidth <= el.clientWidth + 1,
          };
        })
    );
    // (three pieces and two holes)
    expect(parts.length).toBe(5);
    parts.forEach((p, i) => {
      expect(p.fits, `part ${i}`).toBe(true);
      if (i) expect(p.left).toBeGreaterThanOrEqual(parts[i - 1].right - 0.5);
    });
  });
}
