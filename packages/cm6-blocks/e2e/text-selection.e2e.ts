// A text selection that takes in whole blocks makes them look selected (blocks mode: `selectWholeBlocks` in src/editor/lezer-view.ts).
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
test("dragging a text selection over blocks selects them, and a click in the text drops them", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate(() => {
    const ed = (window as any).demo.ed;
    const doc = "(f 1 2)\n(g 3)\n(h 4)\n";
    ed.view.dispatch({
      changes: { from: 0, to: ed.view.state.doc.length, insert: doc },
    });
    ed.setMode("blocks");
  });
  await page.waitForTimeout(300);
  const items = page.locator(".cm-content [role=treeitem]");
  const first = await items.first().boundingBox();
  const last = await items.last().boundingBox();
  const content = await page.locator(".cm-content").boundingBox();
  if (!first || !last || !content) throw new Error("no boxes");
  const picked = () =>
    page.evaluate(() =>
      (window as any).demo.ed
        .selectedBlocks()
        .map((n: any) =>
          (window as any).demo.ed.view.state.sliceDoc(n.from, n.to)
        )
    );
  // from the empty space right of the first block to the empty space below the last one: the first block is cut into, the others are whole
  const x = content.x + content.width - 6;
  await page.mouse.move(x, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, last.y + last.height + 20, { steps: 8 });
  await page.mouse.up();
  expect(await picked()).toEqual(["(g 3)", "(h 4)"]);
  await expect(page.locator(".blocks-selected")).toHaveCount(6); // (each with what is inside it, as with Space)
  // only the outer blocks are framed: what is inside them is selected (aria-selected) but not drawn again
  const framed = await page.evaluate(
    () =>
      [...document.querySelectorAll(".cm-content .blocks-selected")].filter(
        (e) => getComputedStyle(e).boxShadow !== "none" // (Scheme frames a selection with a shadow and a dotted border)
      ).length
  );
  expect(framed).toBe(2);
  // a click in the empty space puts the cursor there: the selection took in no block, and the ones it had taken in go
  await page.mouse.click(x, first.y + first.height / 2);
  expect(await picked()).toEqual([]);
  await expect(page.locator(".blocks-selected")).toHaveCount(0);
});
