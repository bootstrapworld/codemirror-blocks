// Stage E of doc/experiments/cm6-plain-mode.md in Chromium: real keys in structured mode delete, cut, paste and move whole nodes.
import { test, expect, type Page } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function open(page: Page, doc: string) {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo, undefined, {
    timeout: 15000,
  });
  await page.evaluate((d) => {
    const e = (window as any).demo.ed;
    e.setMode("text");
    e.view.dispatch({
      changes: { from: 0, to: e.view.state.doc.length, insert: d },
    });
    e.setMode("structured");
    e.view.focus();
  }, doc);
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
const mod = process.platform === "darwin" ? "Meta" : "Control";
const PROG = "(f 1 (g 2) 3)\n(h 4)\n(k 5)";

test("structured: Delete on a selected node removes it as block mode does, Delete on a caret is a character", async ({
  page,
}) => {
  await open(page, PROG);
  await sel(page, 5, 10); // "(g 2)"
  await page.keyboard.press("Delete");
  expect(await text(page)).toBe("(f 1 3)\n(h 4)\n(k 5)");
  // the caret is at the neighbour node, a plain Delete is one character now
  expect(
    await page.evaluate(
      () => (window as any).demo.ed.view.state.selection.main.empty
    )
  ).toBe(true);
  await sel(page, 1);
  await page.keyboard.press("Delete");
  expect(await text(page)).toBe("( 1 3)\n(h 4)\n(k 5)");
});

test("structured: cut a node, paste it after another with the real keys", async ({
  page,
}) => {
  await open(page, PROG);
  await sel(page, 20, 25); // "(k 5)"... the last top-level node
  await page.keyboard.press(`${mod}+x`);
  expect(await text(page)).toBe("(f 1 (g 2) 3)\n(h 4)\n");
  await sel(page, 19); // just after "(h 4)"
  await page.keyboard.press(`${mod}+v`);
  expect(await text(page)).toBe("(f 1 (g 2) 3)\n(h 4)\n(k 5)\n");
  await page.keyboard.press(`${mod}+z`);
  expect(await text(page)).toBe("(f 1 (g 2) 3)\n(h 4)\n");
});

test("structured: Alt-PageUp / Alt-PageDown move the selected node among its siblings", async ({
  page,
}) => {
  await open(page, PROG);
  await sel(page, 5, 10);
  await page.keyboard.press("Alt+PageUp");
  expect(await text(page)).toBe("(f (g 2) 1 3)\n(h 4)\n(k 5)");
  await page.keyboard.press("Alt+PageDown");
  await page.keyboard.press("Alt+PageDown");
  expect(await text(page)).toBe("(f 1 3 (g 2))\n(h 4)\n(k 5)");
});
