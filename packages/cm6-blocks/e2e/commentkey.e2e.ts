// Twentieth round: Shift-Ctrl-] edits a top-level comment block, and the comment attached to a block.
import { test, expect } from "./fixtures";

/* eslint-disable @typescript-eslint/no-explicit-any */
const src = async (page: any) =>
  page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());

test("the comment shortcut on a comment block and on a block with a comment", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate(() => {
    const d = (window as any).demo;
    d.ed.view.dispatch({
      changes: {
        from: 0,
        to: d.ed.view.state.doc.length,
        insert: "; mine\n(f 1)\n\n; apart\n\n(g 2)\n",
      },
    });
  });
  const apart = page.getByRole("treeitem", { name: /; apart, a comment/ });
  await apart.click({ position: { x: 4, y: 4 } });
  await expect(apart).toBeFocused();
  await page.keyboard.press("Shift+Control+]");
  const box = page.locator("input.blocks-edit");
  await expect(box).toHaveValue("apart");
  await page.keyboard.type("elsewhere");
  await page.keyboard.press("Enter");
  await expect.poll(() => src(page)).toContain("; elsewhere");
  const f = page.getByRole("treeitem", {
    name: /a f expression .*with comment/,
  });
  await f.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Shift+Control+]");
  await expect(box).toHaveValue("mine");
  await page.keyboard.press("Escape");
  await expect.poll(() => src(page)).toContain("; mine\n(f 1)");
});

test("a doc comment of several lines keeps its lines in the box and in the text", async ({
  page,
}) => {
  const doc = "/**\n * mine\n * and yours\n */\nf(1);\n";
  await page.goto("/index.html?lang=javascript");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate((insert) => {
    const { view } = (window as any).demo.ed;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert } });
  }, doc);
  const f = page.getByRole("treeitem", { name: /with comment/ }).first();
  await f.click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Shift+Control+]");
  const box = page.locator("textarea.blocks-edit");
  await expect(box).toHaveValue("mine\nand yours");
  // (saved as it is, nothing changes)
  await page.keyboard.press("Enter");
  await expect(box).toHaveCount(0);
  expect(await src(page)).toBe(doc);
  await page.keyboard.press("Shift+Control+]");
  await expect(box).toBeFocused();
  // (the box opens with all its text selected, and → goes to the end of that; not End, which moves no caret in Firefox on a Mac)
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("and theirs");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => src(page))
    .toBe("/**\n * mine\n * and yours\n * and theirs\n */\nf(1);\n");
});

test("a block with two comments shows both, and the comment key goes from one to the next", async ({
  page,
}) => {
  await page.goto("/index.html?lang=javascript");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate(() => {
    const { view } = (window as any).demo.ed;
    const insert = "// what it is\nf(1); // why it is\ng();\n";
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert } });
  });
  const f = page.getByRole("treeitem", {
    name: /with 2 comments: what it is; why it is/,
  });
  await f.click({ position: { x: 4, y: 4 } });
  await expect(f).toBeFocused();
  const parts = f.locator("> .blocks-comment > .blocks-comment-part");
  await expect(parts).toHaveText(["what it is", "why it is"]);
  // (one under the other)
  const [a, b] = await Promise.all([
    parts.nth(0).boundingBox(),
    parts.nth(1).boundingBox(),
  ]);
  expect(b!.y).toBeGreaterThanOrEqual(a!.y + a!.height);
  await page.keyboard.press("Shift+Control+]");
  const box = page.locator("input.blocks-edit");
  await expect(box).toHaveValue("what it is");
  await page.keyboard.type("what");
  await page.keyboard.press("Shift+Control+]");
  await expect(box).toHaveValue("why it is");
  await expect(box).toBeFocused();
  await page.keyboard.type("why");
  await page.keyboard.press("Enter");
  await expect(box).toHaveCount(0);
  expect(await src(page)).toBe("// what\nf(1); // why\ng();\n");
});
