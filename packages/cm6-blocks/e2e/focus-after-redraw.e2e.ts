// Keyboard focus stays on a BLOCK after a command that redraws the block that has it (collapse all, grow, extend, shrink): in a long
// document, scrolled to the middle, with a Mac's Option-valued keys, in block mode (soak seeds 10900339, 10900198, 10901509: the focus fell
// to the editor's text and the next key went to CodeMirror's keymap, so "nothing changed and nothing was announced").
import { test, expect } from "@playwright/test";

/* eslint-disable @typescript-eslint/no-explicit-any */
type K = { key: string; code: string; keyCode: number } & Record<string, any>;
const GROW: K = { key: "≠", code: "Equal", keyCode: 187, alt: true };
const SHRINK: K = { key: "–", code: "Minus", keyCode: 189, alt: true };
const EXT_NEXT: K = {
  key: "ArrowDown",
  code: "ArrowDown",
  keyCode: 40,
  alt: true,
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

test("block mode: the focus is on a block after collapse all, grow, extend and shrink in a long document", async ({
  page,
}) => {
  await page.goto("/index.html?lang=scheme");
  await page.waitForSelector(".cm-content [role=treeitem]");
  const forms = Array.from(
    { length: 300 },
    (_, i) => `(define (f${i} x) (+ x ${i} (g x ${i}) (h (k ${i}) x)))`
  ).join("\n");
  await page.evaluate((forms) => {
    const v = (window as any).demo.ed.view;
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: forms + "\n" },
    });
  }, forms);
  const press = (k: K) =>
    page.evaluate((k) => {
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
    }, k);
  const onBlock = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return !!a && a.getAttribute("role") === "treeitem";
    });
  // (a person's next key comes later than a few frames; the focus must be back on a block by then)
  const expectBlockFocus = async (what: string) => {
    await expect.poll(onBlock, { message: what, timeout: 1500 }).toBe(true);
  };
  const focusFormAt = async (frac: number) => {
    await page.evaluate((frac) => {
      const sc = (window as any).demo.ed.view.scrollDOM as HTMLElement;
      sc.scrollTop = frac * (sc.scrollHeight - sc.clientHeight);
    }, frac);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const items = [
        ...document.querySelectorAll<HTMLElement>(
          ".cm-content [role=treeitem]"
        ),
      ];
      // (the form in the middle of what is drawn)
      const tops = items.filter(
        (e) => !e.parentElement?.closest("[role=treeitem]")
      );
      tops[Math.floor(tops.length / 2)].focus();
    });
  };

  for (const frac of [0.35, 0.8]) {
    await focusFormAt(frac);
    await page.waitForTimeout(150);
    await expectBlockFocus("before");
    await press(COLLAPSE_ALL);
    await expectBlockFocus(`collapse all at ${frac}`);
    await press(EXPAND_ALL);
    await expectBlockFocus(`expand all at ${frac}`);
    // inside a form: grow, extend, shrink
    await page.evaluate(() => {
      const ed = (window as any).demo.ed;
      const leaf = [
        ...document.querySelectorAll<HTMLElement>(
          ".cm-content [role=treeitem]"
        ),
      ].find(
        (e) =>
          (e.textContent ?? "").trim() === "x" &&
          !e.querySelector("[role=treeitem]")
      );
      leaf?.focus();
      void ed;
    });
    await expectBlockFocus("leaf");
    for (const k of [GROW, EXT_NEXT, SHRINK, GROW, GROW]) {
      await press(k);
      await expectBlockFocus(`after ${k.code} at ${frac}`);
    }
  }
});
