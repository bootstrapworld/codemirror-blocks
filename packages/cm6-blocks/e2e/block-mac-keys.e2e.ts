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
  expect(await said()).toContain("No next sibling: this is the last one");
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
  expect(await sel()).toBe("f 1 (g 2) 3"); // (the start moves: the previous sibling `f` is added)
});

test("block mode: Option-PageUp / Option-PageDown move the focused block; fold at the caret on a leaf collapses its parent", async ({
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
        insert: "(f 1 2 3)\n(g (h 4))\n",
      },
    });
  });
  const focusLeaf = (text: string) =>
    page.evaluate((text) => {
      const all = [
        ...document.querySelectorAll<HTMLElement>(
          ".cm-content [role=treeitem]"
        ),
      ].filter(
        (e) => e.textContent === text && !e.querySelector("[role=treeitem]")
      );
      all[0].focus();
    }, text);
  const press = (key: string, code: string, extra: object) =>
    page.evaluate(
      ([key, code, extra]) => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", {
            key: key as string,
            code: code as string,
            bubbles: true,
            cancelable: true,
            ...(extra as object),
          })
        );
      },
      [key, code, extra] as const
    );
  const doc = () =>
    page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());
  const focused = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const n = ed.focusedNode();
      return ed.view.state.sliceDoc(n.from, n.to);
    });
  await focusLeaf("2");
  await press("PageUp", "PageUp", { altKey: true });
  expect((await doc()).split("\n")[0]).toBe("(f 2 1 3)");
  expect(await focused()).toBe("2");
  await press("PageUp", "PageUp", { altKey: true }); // (the function is a sibling the eye sees: the texts swap)
  expect((await doc()).split("\n")[0]).toBe("(2 f 1 3)");
  expect(await focused()).toBe("2");
  await press("PageUp", "PageUp", { altKey: true });
  expect(
    await page.evaluate(() => (window as any).demo.ed.said.at(-1))
  ).toMatch(/Already first/);
  await press("PageDown", "PageDown", { altKey: true });
  await press("PageDown", "PageDown", { altKey: true });
  expect((await doc()).split("\n")[0]).toBe("(f 1 2 3)");
  // fold at the caret (Cmd-Option-[) on the leaf 4 collapses `(h 4)` and the focus goes to it
  await focusLeaf("4");
  await press("“", "BracketLeft", { altKey: true, metaKey: true });
  expect(await focused()).toBe("(h 4)");
  expect(
    await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-expanded")
    )
  ).toBe("false");
});

test("block mode, Mac events: extend, select siblings and move use the siblings the eye sees, across slots", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  const SRC = "(define (square x) (* x x))\n";
  await page.evaluate((src) => {
    const d = (window as any).demo;
    d.ed.view.dispatch({
      changes: { from: 0, to: d.ed.view.state.doc.length, insert: src },
    });
  }, SRC);
  const press = (key: string, code: string, extra: object) =>
    page.evaluate(
      ([key, code, extra]) => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", {
            key: key as string,
            code: code as string,
            bubbles: true,
            cancelable: true,
            ...(extra as object),
          })
        );
      },
      [key, code, extra] as const
    );
  const ALT = { altKey: true };
  const EXT = { altKey: true, ctrlKey: true, shiftKey: true };
  const doc = () =>
    page.evaluate(() => (window as any).demo.ed.view.state.doc.toString());
  const focused = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const n = ed.focusedNode();
      return n ? ed.view.state.sliceDoc(n.from, n.to) : null;
    });
  const picked = () =>
    page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const t = ed.view.state.doc.toString();
      const bs = ed.selectedBlocks();
      return bs.length
        ? t.slice(
            Math.min(...bs.map((n: any) => n.from)),
            Math.max(...bs.map((n: any) => n.to))
          )
        : "";
    });
  const said = () =>
    page.evaluate(() => (window as any).demo.ed.said.at(-1) as string);
  const focusAt = (pos: number) =>
    page.evaluate((pos) => {
      const ed = (window as any).demo.ed;
      const find = (ns: any[]): any => {
        for (const n of ns) {
          if (n.from === pos && n.slots.every((s: any) => !s.nodes.length))
            return n;
          const k = find(n.slots.flatMap((s: any) => s.nodes));
          if (k) return k;
        }
        return null;
      };
      ed.focusNode(find(ed.roots()));
    }, pos);
  const undo = () => press("z", "KeyZ", { ctrlKey: true, metaKey: true });
  const body = SRC.indexOf("(* x x)");
  // extend: from the second x, the other x, then the operator (a Mac's Option-Ctrl-Shift-Arrow)
  await focusAt(body + 5);
  await press("ArrowUp", "ArrowUp", EXT);
  expect(await picked()).toBe("x x");
  await press("ArrowUp", "ArrowUp", EXT);
  expect(await picked()).toBe("* x x");
  await press("ArrowUp", "ArrowUp", EXT);
  expect(await said()).toMatch(/first one/);
  // select siblings (Option-S: "ß" on a Mac)
  await focusAt(body + 3);
  await press("ß", "KeyS", ALT);
  expect(await picked()).toBe("* x x");
  await page.evaluate(() => (window as any).demo.ed.clearSelection());
  // move: the operator down swaps with the first x, and keeps the focus
  await focusAt(body + 1);
  await press("PageDown", "PageDown", ALT);
  expect(await doc()).toBe("(define (square x) (x * x))\n");
  expect(await focused()).toBe("*");
  await undo();
  expect(await doc()).toBe(SRC);
  // the first body x up (it is the second node of the call)
  await focusAt(body + 3);
  await press("PageUp", "PageUp", ALT);
  expect(await doc()).toBe("(define (square x) (x * x))\n");
  expect(await focused()).toBe("x");
  await undo();
  expect(await doc()).toBe(SRC);
  // the name down swaps with the parameter; both sit between the header's brackets
  await focusAt(SRC.indexOf("square"));
  await press("PageDown", "PageDown", ALT);
  expect(await doc()).toBe("(define (x square) (* x x))\n");
  expect(await focused()).toBe("square");
  await undo();
  expect(await doc()).toBe(SRC);
  // the parameter down, and the body up, would cross the header's bracket: refused with a reason
  await focusAt(SRC.indexOf("x)"));
  await press("PageDown", "PageDown", ALT);
  expect(await doc()).toBe(SRC);
  expect(await said()).toMatch(/closing bracket/);
  await focusAt(body + 1);
  await press("PageUp", "PageUp", ALT);
  expect(await said()).toMatch(/Already first/);
  expect(await doc()).toBe(SRC);
});
