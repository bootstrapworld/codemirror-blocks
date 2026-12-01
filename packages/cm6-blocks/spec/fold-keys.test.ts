/** @jest-environment jsdom */
/* CodeMirror's fold keys are aliases in block mode: fold / unfold the focused block, fold all / unfold all. */
import { LezerBlockEditor } from "../src/lezer-view";
import { commandOf } from "../src/keys";
import { walk } from "../src/doc";
import { make } from "./helpers";
import type { BNode } from "../src/types";

const key = (el: Element, init: KeyboardEventInit) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
  );
const all = (ed: LezerBlockEditor): BNode[] => {
  const o: BNode[] = [];
  ed.roots().forEach((r) => walk(r, (n) => o.push(n)));
  return o;
};
const closed = (ed: LezerBlockEditor) =>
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
});
