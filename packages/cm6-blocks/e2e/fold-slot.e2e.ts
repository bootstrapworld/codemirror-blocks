// The fold markers of structured mode are where the page's fold gutter puts them, with its width: the gutters and the line numbers do not
// move when the mode changes (src/input/structured.ts, `foldSlot`). The demo's Pyret has foldGutter() before lineNumbers().
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
const gutterBoxes = () =>
  (window as any).demo.ed.view.dom
    ? Object.fromEntries(
        [...(window as any).demo.ed.view.dom.querySelectorAll(".cm-gutter")]
          .filter((g: HTMLElement) => g.getBoundingClientRect().width > 0)
          .map((g: HTMLElement) => {
            const r = g.getBoundingClientRect();
            const name = g.classList.contains("cm-lineNumbers")
              ? "lines"
              : "folds";
            return [
              name,
              { left: Math.round(r.left), width: Math.round(r.width) },
            ];
          })
      )
    : {};

test("the fold markers stay where the page's fold gutter puts them in every mode", async ({
  page,
}) => {
  await page.goto("/index.html?lang=pyret");
  await page.waitForSelector(".cm-content [role=treeitem]");
  const at = async (mode: string) => {
    await page.evaluate((m) => (window as any).demo.ed.setMode(m), mode);
    await page.waitForTimeout(200);
    return page.evaluate(gutterBoxes);
  };
  const text = await at("text");

  expect(Object.keys(text).sort()).toEqual(["folds", "lines"]);
  expect(text.folds.left).toBeLessThan(text.lines.left);
  expect(await at("structured")).toEqual(text);
  expect(await at("blocks")).toEqual(text);
  expect(await at("structured")).toEqual(text);
});
