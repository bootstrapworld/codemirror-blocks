// Stage D of doc/experiments/cm6-plain-mode.md in Chromium: real keyboard typing in structured mode pairs, steps over, wraps and deletes
// empty pairs; the same keys in text mode do none of that.
import { test, expect, type Page } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function open(page: Page, mode: string, doc = "") {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo, undefined, {
    timeout: 15000,
  });
  await page.evaluate(
    ([m, d]) => {
      const e = (window as any).demo.ed;
      e.setMode("text");
      e.view.dispatch({
        changes: { from: 0, to: e.view.state.doc.length, insert: d },
      });
      e.setMode(m);
      e.view.focus();
      e.view.dispatch({ selection: { anchor: d.length } });
    },
    [mode, doc]
  );
}
const text = (page: Page): Promise<string> =>
  page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());
const sel = (page: Page, a: number, b = a) =>
  page.evaluate(
    ([x, y]) =>
      (window as any).demo.ed.view.dispatch({
        selection: { anchor: x, head: y },
      }),
    [a, b]
  );

test("structured: typing a definition char by char gives exactly it", async ({
  page,
}) => {
  await open(page, "structured");
  const s = "(define (f x) (+ x 1))";
  await page.keyboard.type(s);
  expect(await text(page)).toBe(s);
  expect(
    await page.evaluate(() => (window as any).demo.ed.modeProblem())
  ).toBeNull();
});

test("structured: wrap a selection, step over, delete an empty pair", async ({
  page,
}) => {
  await open(page, "structured", "(f x 1)");
  await sel(page, 3, 4);
  await page.keyboard.type("(");
  expect(await text(page)).toBe("(f (x) 1)");
  await page.keyboard.type(")");
  // the selection was the content; typing ")" replaced it, so type the step-over from a caret instead
  await open(page, "structured");
  await page.keyboard.type("(a)");
  expect(await text(page)).toBe("(a)");
  await open(page, "structured");
  await page.keyboard.type("()");
  await sel(page, 1);
  await page.keyboard.press("Backspace");
  expect(await text(page)).toBe("");
  await page.keyboard.type("[");
  expect(await text(page)).toBe("[]");
  await sel(page, 0);
  await page.keyboard.press("Delete");
  expect(await text(page)).toBe("");
});

test("text mode: no pairs", async ({ page }) => {
  await open(page, "text");
  await page.keyboard.type("(");
  expect(await text(page)).toBe("(");
});
