/** @jest-environment jsdom */
/* CodeMirror's fold keys are aliases in block mode: fold / unfold the focused block, fold all / unfold all. */
import { EditorInternals } from "../src/editor/lezer-view";
import { commandOf } from "../src/input/keys";
import { walk } from "../src/model/doc";
import { make } from "./helpers";
import type { BNode } from "../src/model/types";

const key = (el: Element, init: KeyboardEventInit) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
  );
const all = (ed: EditorInternals): BNode[] => {
  const o: BNode[] = [];
  ed.roots().forEach((r) => walk(r, (n) => o.push(n)));
  return o;
};
const closed = (ed: EditorInternals) =>
  all(ed).filter(
    (n) =>
      n.slots.length > 0 &&
      ed.renderer.element(n).getAttribute("aria-expanded") === "false"
  ).length;
const ev = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

describe("fold keys in block mode", () => {
  test("the key tests: bracket by key or code, the right modifiers, nothing else", () => {
    expect(
      commandOf(ev({ key: "{", ctrlKey: true, shiftKey: true }), false)
    ).toBe("foldBlock");
    // (Ctrl-Shift-] stays "edit the comment")
    expect(
      commandOf(
        ev({ key: "", code: "BracketRight", ctrlKey: true, shiftKey: true }),
        false
      )
    ).toBe("editComment");
    expect(commandOf(ev({ key: "[", metaKey: true, altKey: true }), true)).toBe(
      "foldBlock"
    );
    expect(commandOf(ev({ key: "]", metaKey: true, altKey: true }), true)).toBe(
      "unfoldBlock"
    );
    expect(
      commandOf(ev({ key: "[", ctrlKey: true, altKey: true }), false)
    ).toBe("collapseAll");
    expect(
      commandOf(ev({ key: "]", ctrlKey: true, altKey: true }), false)
    ).toBe("expandAll");
    expect(commandOf(ev({ key: "[", altKey: true }), false)).toBeNull();
    expect(commandOf(ev({ key: "[", ctrlKey: true }), false)).toBe(
      "insertBefore"
    );
  });

  test("fold / unfold the focused block, then fold all / unfold all", () => {
    const ed = make("scheme", "(define (f x)\n  (g x))\n(h (k 1))");
    const call = all(ed).filter(
      (n) => n.slots.length > 0 && n.kind !== "program"
    )[0];
    ed.focusNode(call);
    const el = () => ed.renderer.element(call);
    key(el(), { key: "{", ctrlKey: true, shiftKey: true });
    expect(el().getAttribute("aria-expanded")).toBe("false");
    expect(ed.focusedNode()).toBe(call);
    key(el(), { key: "]", metaKey: true, altKey: true });
    expect(el().getAttribute("aria-expanded")).toBe("true");
    key(el(), { key: "[", ctrlKey: true, altKey: true });
    expect(closed(ed)).toBeGreaterThan(1);
    key(ed.renderer.element(ed.focusedNode()!), {
      key: "]",
      ctrlKey: true,
      altKey: true,
    });
    expect(closed(ed)).toBe(0);
  });

  test("a leaf or a parameter: fold at the caret collapses the nearest collapsible block and the focus moves to it", () => {
    const ed = make("scheme", "(define (square x) (* x x))\n(h 1)");
    const leaf = all(ed).find(
      (n) => n.slots.length === 0 && ed.language.describe(n).startsWith("x")
    )!;
    ed.focusNode(leaf);
    const call = (() => {
      let p = leaf.parent;
      while (p && !(p.slots.length > 0)) p = p.parent;
      return p!;
    })();
    key(ed.renderer.element(leaf), { key: "[", metaKey: true, altKey: true });
    expect(ed.renderer.element(call).getAttribute("aria-expanded")).toBe(
      "false"
    );
    expect(ed.focusedNode()).toBe(call);
    // (unfold on the collapsed block opens it; on an open one it only says so)
    key(ed.renderer.element(call), { key: "]", metaKey: true, altKey: true });
    expect(ed.renderer.element(call).getAttribute("aria-expanded")).toBe(
      "true"
    );
    key(ed.renderer.element(call), { key: "]", metaKey: true, altKey: true });
    expect(ed.said[ed.said.length - 1]).toMatch(/not collapsed/);
    // (a block that is collapsed already says so)
    key(ed.renderer.element(call), { key: "[", metaKey: true, altKey: true });
    key(ed.renderer.element(call), { key: "[", metaKey: true, altKey: true });
    expect(ed.said[ed.said.length - 1]).toMatch(/Already collapsed/);
  });
});
