import { expect, test, Page } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
// While a block is dragged over bare whitespace, a thin caret shows where a drop would put it (class cm-dropCursor, CodeMirror's own drop-cursor class, out of the flow), at the start of the line where the block will land.
const TEXT = "(a 1)\n\n(b 2)\n(c 3) (d 4)";
async function load(page: Page, text: string) {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => (window as any).demo);
  await page.evaluate((t) => {
    const v = (window as any).demo.ed.view;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
  }, text);
  await page.waitForSelector(".cm-content [role=treeitem]");
}
const top = (page: Page, i: number) =>
  page
    .locator('.cm-content [role="treeitem"]:has(> .blocks-args)')
    .nth(i)
    .boundingBox()
    .then((b) => b!);
async function start(page: Page) {
  const b = await top(page, 0);
  await page.mouse.move(b.x + 6, b.y + 6);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 40, { steps: 4 });
}
const caret = (page: Page) => page.locator(".cm-dropCursor");
const contentHeight = (page: Page) =>
  page.evaluate(
    () => document.querySelector(".cm-content")!.getBoundingClientRect().height
  );

test("over the blank line between blocks: a caret on it", async ({ page }) => {
  await load(page, TEXT);
  const a = await top(page, 0);
  const b = await top(page, 1);
  await start(page);
  const y = (a.y + a.height + b.y) / 2;
  await page.mouse.move(a.x + 200, y, { steps: 4 });
  await expect(caret(page)).toHaveCount(1);
  const l = (await caret(page).boundingBox())!;
  expect(l.y).toBeGreaterThan(a.y + a.height - 4);
  expect(l.y).toBeLessThan(b.y + 2);
  // (thin, and at the left edge of the lines, not at the pointer's column)
  expect(l.width).toBeLessThan(6);
  expect(
    await caret(page).evaluate((e) => getComputedStyle(e).borderLeftWidth)
  ).not.toBe("0px");
  expect(l.height).toBeLessThan(60);
  expect(Math.abs(l.x - a.x)).toBeLessThan(20);
  expect(
    await caret(page).evaluate((e) => getComputedStyle(e).pointerEvents)
  ).toBe("none");
  const h = await contentHeight(page);
  await page.mouse.move(a.x + 260, y + 1);
  expect(await contentHeight(page)).toBe(h);
  await page.mouse.up();
  await expect(caret(page)).toHaveCount(0);
});

test("right of a line of text: a caret at the start of the line below", async ({
  page,
}) => {
  await load(page, TEXT);
  const a = await top(page, 0);
  await start(page);
  await page.mouse.move(a.x + 700, a.y + a.height / 2, { steps: 4 });
  await expect(caret(page)).toHaveCount(1);
  const l = (await caret(page).boundingBox())!;
  expect(Math.abs(l.y - (a.y + a.height))).toBeLessThan(14);
  await page.keyboard.press("Escape");
  await expect(caret(page)).toHaveCount(0);
});

test("below the last block: a caret under it, gone after the drop", async ({
  page,
}) => {
  await load(page, "(a 1)\n(b 2)\n");
  const last = await top(page, 1);
  await start(page);
  const content = (await page.locator(".cm-content").boundingBox())!;
  await page.mouse.move(last.x + 100, content.y + content.height - 2, {
    steps: 4,
  });
  await expect(caret(page)).toHaveCount(1);
  const l = (await caret(page).boundingBox())!;
  expect(l.y).toBeGreaterThan(last.y + last.height - 6);
  await page.mouse.up();
  await expect(caret(page)).toHaveCount(0);
});

test("over a block, no caret shows", async ({ page }) => {
  await load(page, TEXT);
  const b = await top(page, 1);
  await start(page);
  await page.mouse.move(b.x + 10, b.y + b.height / 2, { steps: 4 });
  await expect(caret(page)).toHaveCount(0);
  await page.mouse.up();
});

test("the caret is where the block lands (right of a line of text)", async ({
  page,
}) => {
  await load(page, TEXT);
  const last = await top(page, 3);
  await start(page);
  await page.mouse.move(last.x + 700, last.y + last.height / 2, { steps: 4 });
  await expect(caret(page)).toHaveCount(1);
  const c = (await caret(page).boundingBox())!;
  await page.mouse.up();
  await expect(caret(page)).toHaveCount(0);
  // (the moved block is the last top-level block now: its box starts at the caret, on a line of its own)
  const n = await page
    .locator('.cm-content [role="treeitem"]:has(> .blocks-args)')
    .count();
  const moved = await top(page, n - 1);
  // (the caret stood at the bottom of the line of "(c 3) (d 4)": the block is on the line right below it, at its left edge; the lines above
  // are shorter once the block has left them, so the heights are not compared)
  expect(
    await page.evaluate(() => (window as any).demo.ed.view.state.doc.toString())
  ).toMatch(/\(c 3\) \(d 4\)\n\(a 1\)$/);
  expect(Math.abs(moved.x - c.x)).toBeLessThan(20);
});
