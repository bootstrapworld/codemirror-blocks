import { expect, test, Page } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
// While a block is dragged over bare whitespace, a line shows where a drop would put it (class blocks-drop-line, out of the flow).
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
const line = (page: Page) => page.locator(".blocks-drop-line");
const contentHeight = (page: Page) =>
  page.evaluate(
    () => document.querySelector(".cm-content")!.getBoundingClientRect().height
  );

test("over the blank line between blocks: a line through it", async ({
  page,
}) => {
  await load(page, TEXT);
  const a = await top(page, 0);
  const b = await top(page, 1);
  await start(page);
  const y = (a.y + a.height + b.y) / 2;
  await page.mouse.move(a.x + 200, y, { steps: 4 });
  await expect(line(page)).toHaveCount(1);
  const l = (await line(page).boundingBox())!;
  expect(l.y).toBeGreaterThan(a.y + a.height - 4);
  expect(l.y).toBeLessThan(b.y + 2);
  expect(
    await line(page).evaluate((e) => getComputedStyle(e).pointerEvents)
  ).toBe("none");
  const h = await contentHeight(page);
  await page.mouse.move(a.x + 260, y + 1);
  expect(await contentHeight(page)).toBe(h);
  await page.mouse.up();
  await expect(line(page)).toHaveCount(0);
});

test("right of a line of text: a line at the bottom of that line", async ({
  page,
}) => {
  await load(page, TEXT);
  const a = await top(page, 0);
  await start(page);
  await page.mouse.move(a.x + 700, a.y + a.height / 2, { steps: 4 });
  await expect(line(page)).toHaveCount(1);
  const l = (await line(page).boundingBox())!;
  expect(Math.abs(l.y - (a.y + a.height))).toBeLessThan(14);
  await page.keyboard.press("Escape");
  await expect(line(page)).toHaveCount(0);
});

test("below the last block: a line under it, gone after the drop", async ({
  page,
}) => {
  await load(page, "(a 1)\n(b 2)\n");
  const last = await top(page, 1);
  await start(page);
  const content = (await page.locator(".cm-content").boundingBox())!;
  await page.mouse.move(last.x + 100, content.y + content.height - 2, {
    steps: 4,
  });
  await expect(line(page)).toHaveCount(1);
  const l = (await line(page).boundingBox())!;
  expect(l.y).toBeGreaterThan(last.y + last.height - 6);
  await page.mouse.up();
  await expect(line(page)).toHaveCount(0);
});

test("over a block, no line shows", async ({ page }) => {
  await load(page, TEXT);
  const b = await top(page, 1);
  await start(page);
  await page.mouse.move(b.x + 10, b.y + b.height / 2, { steps: 4 });
  await expect(line(page)).toHaveCount(0);
  await page.mouse.up();
});
