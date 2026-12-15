/** @jest-environment jsdom */
// Soak seeds 89337, 241591, 549956: Alt-- after Alt-= gives back the whole selection, an error block inside a selected block included.
import { walk } from "../src/model/doc";
import { make } from "./helpers";
import type { BNode } from "../src/model/types";

const SRC: Record<string, string> = {
  scheme: "(define (f x) (g (h 1 #;) 2))\n(k 3)\n",
  javascript: "f(g(h(1, ), 2));\nk(3);\n",
  python: "f(g(h(1, ), 2))\nk(3)\n",
};

describe.each(Object.keys(SRC))("shrink after grow: %s", (l) => {
  test("the selection is what it was, errors and all", () => {
    const ed = make(l, SRC[l]);
    const nodes: BNode[] = [];
    ed.roots().forEach((r) => walk(r, (n) => nodes.push(n)));
    const holder = nodes.find(
      (n) =>
        n.kind !== "error" &&
        n.slots.some((s) => s.nodes.some((c) => c.kind === "error")) &&
        n.parent
    );
    // (a language whose recovery makes no error block here has nothing to show)
    if (!holder) return;
    ed.focusNode(holder);
    const inside: BNode[] = [];
    walk(holder, (n) => inside.push(n));
    ed.renderer.replaceSelection(inside);
    const key = (init: KeyboardEventInit): void => {
      ed.renderer.element(ed.focusedNode()!).dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          altKey: true,
          ...init,
        })
      );
    };
    const all = (): number[] => ed.selection().map((n) => n.id);
    const start = all();
    expect(ed.selection().some((n) => n.kind === "error")).toBe(true);
    key({ key: "=", code: "Equal" });
    expect(all()).not.toEqual(start);
    key({ key: "-", code: "Minus" });
    expect(all()).toEqual(start);
  });
});
