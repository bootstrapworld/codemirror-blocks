// The fold markers of structured mode are where the page's fold gutter puts them, with its width: the gutters and the line numbers do not
// move when the mode changes (src/input/structured.ts, `foldSlot`). The demo's Pyret has foldGutter() before lineNumbers().
// Offsets and widths are compared as they are (no rounding): jsdom has no layout, so this needs a real browser.
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
const gutterBoxes = () => {
  const out: Record<string, { left: number; width: number }> = {};
  for (const g of (window as any).demo.ed.view.dom.querySelectorAll(
    ".cm-gutter"
  ) as HTMLElement[]) {
    const r = g.getBoundingClientRect();
    if (r.width <= 0) continue;
    const name = g.classList.contains("cm-lineNumbers") ? "lines" : "folds";
    out[name] = { left: r.left, width: r.width };
  }
  return out;
};

test("the fold markers stay where the page's fold gutter puts them, as wide, in every mode", async ({
  page,
}) => {
  await page.goto("/index.html?lang=pyret");
  await page.waitForSelector(".cm-content [role=treeitem]");
  const at = async (mode: string) => {
    await page.evaluate((m) => (window as any).demo.ed.setMode(m), mode);
    await page.waitForTimeout(300);
    return page.evaluate(gutterBoxes);
  };
  const same = (
    got: Awaited<ReturnType<typeof at>>,
    want: Awaited<ReturnType<typeof at>>
  ) => {
    expect(Object.keys(got).sort()).toEqual(["folds", "lines"]);
    for (const k of ["folds", "lines"] as const) {
      expect(got[k].left).toBeCloseTo(want[k].left, 1);
      expect(got[k].width).toBeCloseTo(want[k].width, 1);
    }
  };
  const text = await at("text");
  expect(Object.keys(text).sort()).toEqual(["folds", "lines"]);
  expect(text.folds.left).toBeLessThan(text.lines.left);
  same(await at("structured"), text);
  same(await at("blocks"), text);
  same(await at("structured"), text);
  // (the second time in structured mode: the page's gutter has been hidden once before)
  same(await at("text"), text);
  same(await at("structured"), text);
});

test("a mode entered while the editor has no layout still gets the page's fold gutter's width", async ({
  page,
}) => {
  await page.goto("/index.html?lang=pyret");
  await page.waitForSelector(".cm-content [role=treeitem]");
  const boxes = async () => {
    await page.waitForTimeout(300);
    return page.evaluate(gutterBoxes);
  };
  await page.evaluate(() => (window as any).demo.ed.setMode("text"));
  const text = await boxes();
  // (an editor in a hidden container, as a page's tab or dialog is before it is shown: nothing can be measured)
  await page.evaluate(() => {
    const d = (window as any).demo.ed.view.dom as HTMLElement;
    d.style.display = "none";
    (window as any).demo.ed.setMode("structured");
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    ((window as any).demo.ed.view.dom as HTMLElement).style.display = "";
    (window as any).demo.ed.view.requestMeasure();
  });
  const shown = await boxes();
  expect(Object.keys(shown).sort()).toEqual(["folds", "lines"]);
  for (const k of ["folds", "lines"] as const) {
    expect(shown[k].left).toBeCloseTo(text[k].left, 1);
    expect(shown[k].width).toBeCloseTo(text[k].width, 1);
  }
});

test("the gutters are right in the same update that changes the mode, before any frame", async ({
  page,
}) => {
  await page.goto("/index.html?lang=pyret");
  await page.waitForSelector(".cm-content [role=treeitem]");
  // (read in the same task as the switch: no frame, timer or measure can come between, so this is what the first paint has)
  const run = (modes: string[]) =>
    page.evaluate(
      ([gb, list]) => {
        const read = new Function(`return (${gb})()`) as () => Record<
          string,
          { left: number; width: number }
        >;
        const out: Record<string, unknown>[] = [];
        for (const m of list) {
          (window as any).demo.ed.setMode(m);
          out.push({ mode: m, ...read() });
        }
        return out;
      },
      [gutterBoxes.toString(), modes] as const
    );
  await page.evaluate(() => (window as any).demo.ed.setMode("text"));
  await page.waitForTimeout(300);
  const text = await page.evaluate(gutterBoxes);
  const frames = await run([
    "structured",
    "blocks",
    "text",
    "structured",
    "text",
  ]);
  for (const f of frames as any[]) {
    expect(Object.keys(f).sort()).toEqual(["folds", "lines", "mode"]);
    expect(f.folds.left, f.mode).toBeCloseTo(text.folds.left, 1);
    expect(f.folds.width, f.mode).toBeCloseTo(text.folds.width, 1);
    expect(f.lines.left, f.mode).toBeCloseTo(text.lines.left, 1);
    expect(f.lines.width, f.mode).toBeCloseTo(text.lines.width, 1);
  }
});
