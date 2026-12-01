// The structured chords in block mode (stage C correction): Alt-Space, Ctrl-Alt-Right / Left are aliases of Space, Right, Left; Alt-=,
// Alt--, Shift-Ctrl-Alt-Down / Up and Alt-S select by structure. Real key presses in Chromium.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
test("block mode: the structured chords work on blocks", async ({ page }) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate(() => {
    const d = (window as any).demo;
    d.ed.view.dispatch({
      changes: {
        from: 0,
        to: d.ed.view.state.doc.length,
        insert: "(f 1 (g 2) 3)\n(h 4)\n",
      },
    });
  });
  const picked = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const t = ed.view.state.doc.toString();
      return ed.selectedBlocks().map((n: any) => t.slice(n.from, n.to));
    });
  const focused = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const n = ed.focusedNode();
      return n && ed.view.state.doc.sliceString(n.from, n.to);
    });
  const lit = (t: string) =>
    page
      .locator(".cm-content .blocks-literal", { hasText: new RegExp(`^${t}$`) })
      .first();
  await lit("2").click({ modifiers: ["Shift"] });
  await page.keyboard.press("Alt+Space");
  expect(await picked()).toEqual(["2"]);
  await page.keyboard.press("Alt+Space");
  expect(await picked()).toEqual([]);
  await page.keyboard.press("Alt+Equal");
  expect(await picked()).toEqual(["2"]);
  await page.keyboard.press("Alt+Equal");
  expect(await picked()).toEqual(["(g 2)"]);
  await page.keyboard.press("Alt+Equal");
  expect(await picked()).toEqual(["(f 1 (g 2) 3)"]);
  await page.keyboard.press("Alt+Minus");
  expect(await picked()).toEqual(["(g 2)"]);
  await page.keyboard.press("Escape");
  await lit("1").click({ modifiers: ["Shift"] });
  await page.keyboard.press("Control+Alt+Shift+ArrowDown");
  expect(await picked()).toEqual(["1", "(g 2)"]);
  await page.keyboard.press("Control+Alt+Shift+ArrowDown");
  expect(await picked()).toEqual(["1", "(g 2)", "3"]);
  await page.keyboard.press("Escape");
  await lit("3").click({ modifiers: ["Shift"] });
  await page.keyboard.press("Control+Alt+Shift+ArrowUp");
  expect(await picked()).toEqual(["(g 2)", "3"]);
  await page.keyboard.press("Escape");
  await lit("1").click({ modifiers: ["Shift"] });
  await page.keyboard.press("Alt+s");
  expect((await picked()).length).toBe(4); // (f, 1, (g 2), 3)
  await page.keyboard.press("Escape");
  // aliases of Right / Left: into the first child, out to the parent
  await page.evaluate(() =>
    (window as any).demo.ed.focusNode((window as any).demo.ed.roots()[0])
  );
  await page.keyboard.press("Control+Alt+ArrowRight");
  expect(await focused()).toBe("f");
  await page.keyboard.press("Control+Alt+ArrowLeft");
  expect(await focused()).toBe("(f 1 (g 2) 3)");
});
