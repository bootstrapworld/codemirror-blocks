// Block mode with a Mac's Option: Option rewrites `key` ("≠", "–", "“") while `code` stays physical. The events are dispatched by hand
// (Playwright's Alt+Equal gives key "="), on the focused block, as Chrome on a Mac delivers them.
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
type K = {
  key: string;
  code: string;
  keyCode: number;
  alt?: boolean;
  meta?: boolean;
  ctrl?: boolean;
  shift?: boolean;
};
const GROW: K = { key: "≠", code: "Equal", keyCode: 187, alt: true };
const SHRINK: K = { key: "–", code: "Minus", keyCode: 189, alt: true };
const SIBS: K = { key: "ß", code: "KeyS", keyCode: 83, alt: true };
const NEXT_EXT: K = {
  key: "ArrowDown",
  code: "ArrowDown",
  keyCode: 40,
  alt: true,
  ctrl: true,
  shift: true,
};
const FOLD: K = {
  key: "“",
  code: "BracketLeft",
  keyCode: 219,
  alt: true,
  meta: true,
};
const UNFOLD: K = {
  key: "‘",
  code: "BracketRight",
  keyCode: 221,
  alt: true,
  meta: true,
};
const FOLD_CTRL_SHIFT: K = {
  key: "{",
  code: "BracketLeft",
  keyCode: 219,
  ctrl: true,
  shift: true,
};
const COLLAPSE_ALL: K = {
  key: "“",
  code: "BracketLeft",
  keyCode: 219,
  alt: true,
  ctrl: true,
};
const EXPAND_ALL: K = {
  key: "‘",
  code: "BracketRight",
  keyCode: 221,
  alt: true,
  ctrl: true,
};

test("block mode: Mac Option chords", async ({ page }) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  await page.evaluate(() => {
    const d = (window as any).demo;
    d.ed.view.dispatch({
      changes: {
        from: 0,
        to: d.ed.view.state.doc.length,
        insert: "(* x x)\n(f 1 (g 2) 3)\n",
      },
    });
    (window as any).beeps = [];
    d.ed.setSounds?.(true);
    d.ed.options.playSound = (s: string, e: string) =>
      s === "beep" && (window as any).beeps.push(e);
  });
  const press = (k: K) =>
    page.evaluate((k) => {
      const ed = (window as any).demo.ed;
      const n = ed.focusedNode();
      const el = document.activeElement as HTMLElement;
      const ev = new KeyboardEvent("keydown", {
        key: k.key,
        code: k.code,
        altKey: !!k.alt,
        metaKey: !!k.meta,
        ctrlKey: !!k.ctrl,
        shiftKey: !!k.shift,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(ev, "keyCode", { get: () => k.keyCode });
      el.dispatchEvent(ev);
      return { prevented: ev.defaultPrevented, node: !!n };
    }, k);
  const beeps = async () => {
    const b = await page.evaluate(() => (window as any).beeps.splice(0));
    return b as string[];
  };
  const said = () =>
    page.evaluate(() => (window as any).demo.ed.said.slice(-4) as string[]);
  const picked = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const t = ed.view.state.doc.toString();
      return ed.selectedBlocks().map((n: any) => t.slice(n.from, n.to));
    });
  const focusText = (text: string, nth = 0) =>
    page.evaluate(
      ([text, nth]) => {
        const all = [
          ...document.querySelectorAll<HTMLElement>(
            ".cm-content [role=treeitem]"
          ),
        ].filter(
          (e) =>
            (e.textContent ?? "").replace(/\s/g, "") === text.replace(/\s/g, "")
        );
        const leaf = all.filter((e) => !e.querySelector("[role=treeitem]"));
        (leaf[nth as number] ?? all[0]).focus();
      },
      [text, nth] as const
    );

  // nested: grow selects the parent, shrink restores
  await focusText("x", 1);
  expect(await press(GROW)).toMatchObject({ prevented: true });
  expect(await beeps()).toEqual([]);
  expect(await picked()).toEqual(["x"]);
  await press(GROW);
  expect(await picked()).toEqual(["(* x x)"]);
  await press(SHRINK);
  expect(await picked()).toEqual(["x"]);
  await press(SHRINK);
  expect(await picked()).toEqual([]);
  expect(await beeps()).toEqual([]);
  // extend, siblings
  await page.keyboard.press("Escape");
  await focusText("x", 0);
  await press(NEXT_EXT);
  await press(NEXT_EXT);
  expect(await picked()).toEqual(["x", "x"]);
  expect(await beeps()).toEqual(["select-refused"]); // (no sibling after the second x)
  expect(await said()).toContain("No next sibling to add to the selection");
  await page.keyboard.press("Escape");
  await focusText("2");
  await press(SIBS);
  expect(await picked()).toEqual(["g", "2"]);
  await page.keyboard.press("Escape");
  await focusText("1");
  await press(SIBS);
  expect((await picked()).length).toBe(4);
  await page.keyboard.press("Escape");
  // fold / unfold the focused block
  const collapsed = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      return (
        ed.focusedNode() &&
        (document.activeElement as HTMLElement).getAttribute("aria-expanded")
      );
    });
  await focusText("g 2");
  await press(FOLD);
  expect(await collapsed()).toBe("false");
  await press(UNFOLD);
  expect(await collapsed()).toBe("true");
  await press(FOLD_CTRL_SHIFT);
  expect(await collapsed()).toBe("false");
  await press(UNFOLD);
  await press(COLLAPSE_ALL);
  expect(
    await page.locator(".cm-content [aria-expanded=false]").count()
  ).toBeGreaterThan(1);
  await press(EXPAND_ALL);
  expect(await page.locator(".cm-content [aria-expanded=false]").count()).toBe(
    0
  );
  expect(await beeps()).toEqual([]);

  // top level: grow selects the block, then all the top-level blocks, then says why it cannot go on
  await focusText("* x x");
  await press(GROW);
  expect(await picked()).toEqual(["(* x x)"]);
  await press(GROW);
  expect((await picked()).length).toBe(2); // both top-level blocks
  expect(await beeps()).toEqual([]);
  await press(GROW);
  expect(await beeps()).toEqual(["no-parent"]);
  expect(await said()).toContain("No parent block to select");
  await press(SHRINK);
  expect(await picked()).toEqual(["(* x x)"]);
  await press(SHRINK);
  await press(SHRINK);
  expect(await beeps()).toEqual(["select-refused"]);
  expect(await said()).toContain("Nothing to shrink back to");

  // extend from a compound block (selecting a block selects what is inside it too) and from a whole-sibling selection
  await page.keyboard.press("Escape");
  await focusText("g 2");
  await press({ key: " ", code: "Space", keyCode: 32, alt: true });
  expect(await picked()).toEqual(["(g 2)"]);
  const NEXT: K = NEXT_EXT;
  const PREV: K = { ...NEXT_EXT, key: "ArrowUp", code: "ArrowUp", keyCode: 38 };
  await press(NEXT);
  expect((await picked())[0]).toBe("(g 2)");
  expect(await picked()).toContain("3");
  await press(PREV);
  expect(await picked()).toContain("1");
  await press(PREV);
  expect(await picked()).toContain("f");
  expect(await beeps()).toEqual([]);
  await press(PREV);
  expect(await beeps()).toEqual(["select-refused"]);
  await page.keyboard.press("Escape");
  await focusText("1");
  await press(SIBS);
  await press(NEXT);
  expect(await beeps()).toEqual(["select-refused"]); // (all the siblings: nothing after)
});

test("structured mode: Mac-style extend by sibling", async ({ page }) => {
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
        insert: "(f 1 (g 2) 3 4)",
      },
    });
    d.ed.view.focus();
  });
  const down = mac ? "ArrowDown" : "PageDown";
  const up = mac ? "ArrowUp" : "PageUp";
  const press = (name: string) =>
    page.evaluate(
      ([name]) => {
        const v = (window as any).demo.ed.view;
        const code = name;
        const ev = new KeyboardEvent("keydown", {
          key: name,
          code,
          ctrlKey: true,
          altKey: true,
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        });
        v.contentDOM.dispatchEvent(ev);
        return ev.defaultPrevented;
      },
      [name]
    );
  const sel = () =>
    page.evaluate(() => {
      const v = (window as any).demo.ed.view;
      const m = v.state.selection.main;
      return v.state.sliceDoc(m.from, m.to);
    });
  const caretAt = (n: number) =>
    page.evaluate(
      (n) =>
        (window as any).demo.ed.view.dispatch({ selection: { anchor: n } }),
      n
    );
  await caretAt(3); // in `1`... a caret first takes its node
  expect(await press(down)).toBe(true);
  expect(await sel()).toBe("1");
  await press(down);
  expect(await sel()).toBe("1 (g 2)");
  await press(down);
  expect(await sel()).toBe("1 (g 2) 3");
  await press(up);
  expect(await sel()).toBe("1 (g 2) 3"); // (the start moves: the previous sibling `f` is added)
});
