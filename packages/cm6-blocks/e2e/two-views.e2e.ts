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

test("the bar between the views resizes them, by dragging and with the keys", async ({
  page,
}) => {
  const bar = page.locator("#splitBar");
  const width = async (id: string): Promise<number> =>
    (await page.locator(id).boundingBox())!.width;
  const all = (await width("#app")) + (await width("#app2"));
  expect(await width("#app")).toBeCloseTo(all / 2, 0);

  const box = (await bar.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 2 + 150, y, { steps: 5 });
  await page.mouse.up();
  expect(await width("#app")).toBeCloseTo(all / 2 + 150, 0);
  expect(await width("#app2")).toBeCloseTo(all / 2 - 150, 0);
  // (it is let go: the mouse moves on without it)
  await page.mouse.move(box.x - 100, y);
  expect(await width("#app")).toBeCloseTo(all / 2 + 150, 0);

  await expect(bar).toBeFocused();
  await page.keyboard.press("Home");
  await expect(bar).toHaveAttribute("aria-valuenow", "15");
  expect(await width("#app")).toBeCloseTo(all * 0.15, 0);
  await page.keyboard.press("ArrowRight");
  await expect(bar).toHaveAttribute("aria-valuenow", "17");
  await bar.dblclick();
  expect(await width("#app")).toBeCloseTo(all / 2, 0);
  expect(await problems(page)).toEqual([]);

  // one view has all the room, and no bar
  await page.click("#second");
  await expect(bar).toBeHidden();
  expect(await width("#app")).toBe(page.viewportSize()!.width);
});

test("on a narrow page the bar lies between the views", async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 800 });
  const bar = page.locator("#splitBar");
  await expect(bar).toHaveAttribute("aria-orientation", "horizontal");
  const before = (await page.locator("#app").boundingBox())!;
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 4 - 80, { steps: 5 });
  await page.mouse.up();
  const after = (await page.locator("#app").boundingBox())!;
  expect(after.height).toBeCloseTo(before.height - 80, 0);
  expect(after.width).toBe(500);
});
