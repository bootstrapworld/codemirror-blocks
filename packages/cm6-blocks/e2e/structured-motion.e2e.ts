// Stage C of doc/experiments/cm6-plain-mode.md in Chromium: the structural keys of structured mode move the selection by node, and the
// ordinary arrows still move the caret by character.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
test("structured mode: structural keys select nodes, plain arrows move the caret", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForFunction(() => !!(window as any).demo, undefined, {
    timeout: 15000,
  });
  const mac = await page.evaluate(() =>
    /Mac|iPhone|iPad/.test(navigator.platform)
  );
  await page.evaluate(() => {
    const d = (window as any).demo;
    d.ed.setMode("structured");
    d.ed.view.dispatch({
      changes: {
        from: 0,
        to: d.ed.view.state.doc.length,
        insert: "(f 1 (g 2) 3)",
      },
    });
    d.ed.view.dispatch({ selection: { anchor: 3 } });
    d.ed.view.focus();
  });
  const sel = () =>
    page.evaluate(() => {
      const v = (window as any).demo.ed.view;
      const m = v.state.selection.main;
      return [m.anchor, m.head, v.state.sliceDoc(m.from, m.to)];
    });
  // ordinary arrows: by character
  await page.keyboard.press("ArrowRight");
  expect(await sel()).toEqual([4, 4, ""]);
  await page.keyboard.press("ArrowLeft");
  expect(await sel()).toEqual([3, 3, ""]);
  await page.keyboard.press("Shift+ArrowRight");
  expect(await sel()).toEqual([3, 4, "1"]);
  await page.keyboard.press("ArrowLeft");
  // the structural keys (next sibling is Ctrl-Alt-Down on a Mac, Ctrl-Alt-PageDown elsewhere)
  const next = mac ? "Control+Alt+ArrowDown" : "Control+Alt+PageDown";
  const prev = mac ? "Control+Alt+ArrowUp" : "Control+Alt+PageUp";
  await page.keyboard.press("Alt+Space");
  expect(await sel()).toEqual([3, 4, "1"]);
  await page.keyboard.press(next);
  expect(await sel()).toEqual([5, 10, "(g 2)"]);
  // (the order of block mode's Down: from a node on to its first child, and back)
  await page.keyboard.press(next);
  expect(await sel()).toEqual([6, 7, "g"]);
  await page.keyboard.press(prev);
  expect(await sel()).toEqual([5, 10, "(g 2)"]);
  await page.keyboard.press("Control+Alt+ArrowRight");
  expect(await sel()).toEqual([6, 7, "g"]);
  await page.keyboard.press("Control+Alt+ArrowLeft");
  expect(await sel()).toEqual([5, 10, "(g 2)"]);
  await page.keyboard.press("Alt+Equal");
  expect(await sel()).toEqual([0, 13, "(f 1 (g 2) 3)"]);
  await page.keyboard.press("Alt+Equal"); // the top: stays
  expect(await sel()).toEqual([0, 13, "(f 1 (g 2) 3)"]);
  await page.keyboard.press("Alt+Minus");
  expect(await sel()).toEqual([5, 10, "(g 2)"]);
  await page.keyboard.press(prev);
  expect(await sel()).toEqual([3, 4, "1"]);
  await page.keyboard.press("Alt+End");
  expect(await sel()).toEqual([11, 12, "3"]);
  await page.keyboard.press("Alt+Home");
  expect(await sel()).toEqual([0, 13, "(f 1 (g 2) 3)"]);
  await page.keyboard.press("Alt+End");
  await page.keyboard.press("Alt+s");
  expect((await sel())[2]).toBe("1 (g 2) 3");
});
