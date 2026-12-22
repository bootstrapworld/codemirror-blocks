// The demo's second view: two editors on one document, side by side, each with its own mode button (demo/shared-document.ts).
import { test, expect, type Page } from "./fixtures";
import { outPath } from "./out";

const doc = (page: Page, which: "editor" | "editor2"): Promise<string> =>
  page.evaluate((id) => {
    const { demo } = window as unknown as {
      demo: {
        ed: { view: { state: { doc: object } } };
        second(): typeof demo.ed;
      };
    };
    return String((id === "editor" ? demo.ed : demo.second()).view.state.doc);
  }, which);
const problems = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { demo: { check(): string[] } }).demo.check()
  );

test.beforeEach(async ({ page }) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector("#editor .blocks-value");
  await page.evaluate(() =>
    (window as unknown as { demo: { show(t: string): void } }).demo.show(
      "(f 1 2)\n(h 4)"
    )
  );
  await page.click("#second");
  await page.waitForSelector("#editor2 .cm-line");
});

test("typing in the text view changes the blocks, and a block's box changes the text", async ({
  page,
}) => {
  const line = page.locator("#editor2 .cm-line").last();
  await expect(line).toHaveText("(h 4)");
  await line.click();
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type(" 55");
  await expect(
    page.locator("#editor .blocks-value", { hasText: "55" })
  ).toBeVisible();
  expect(await doc(page, "editor")).toBe("(f 1 2)\n(h 4 55)");
  // (the typing goes on in the view it is in)
  expect(
    await page.evaluate(
      () => !!document.activeElement?.closest("#editor2 .cm-content")
    )
  ).toBe(true);

  await page.locator("#editor .blocks-value", { hasText: "55" }).click();
  await page.locator("#editor .blocks-edit").fill("(k 6)");
  await page.keyboard.press("Enter");
  await expect(line).toHaveText("(h 4 (k 6))");
  expect(await problems(page)).toEqual([]);
  await page.screenshot({ path: outPath("screens", "two-views.png") });
});

test("a block dragged in one view moves in the other, both in blocks", async ({
  page,
}) => {
  await page.click("#app2 .blocks-toggle-btn");
  const moved = page.locator("#editor2 .blocks-value", { hasText: "4" });
  await expect(moved).toBeVisible();
  // (the morph has to end before a block can be dragged)
  await expect(page.locator(".blocks-morph")).toHaveCount(0);
  const four = (await page
    .locator("#editor .blocks-value", { hasText: "4" })
    .boundingBox())!;
  const x = four.x + four.width / 2;
  const y = four.y + four.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 3, { steps: 3 });
  await page.waitForSelector(".blocks-dragging"); // (the gaps widen when the drag starts: measure after that)
  const gap = (await page
    .locator('#editor .blocks-gap[data-index="0"]')
    .first()
    .boundingBox())!;
  await page.mouse.move(gap.x + gap.width / 2, gap.y + gap.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect.poll(() => doc(page, "editor")).toBe("(f 4 1 2)\n(h)");
  expect(await doc(page, "editor2")).toBe("(f 4 1 2)\n(h)");
  await expect(page.locator("#editor2 .blocks-value")).toHaveText([
    "f",
    "4",
    "1",
    "2",
    "h",
  ]);
});

test("the button hides the second view, and the first goes on alone", async ({
  page,
}) => {
  await page.click("#second");
  await expect(page.locator("#app2")).toBeHidden();
  await page.click("#small");
  await page.waitForSelector("#editor .blocks-value");
  expect(await problems(page)).toEqual([]);
});
