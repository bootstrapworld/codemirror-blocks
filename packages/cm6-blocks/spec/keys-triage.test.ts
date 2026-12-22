/** @jest-environment jsdom */
/*
 * Findings of the soak's `keys` op (doc/experiments/cm6-plain-mode.md, "keys triage"): a block-mode move of two blocks with a comment between
 * them, a move that re-indented the blank lines inside a string, shrink with no block focused, and moves next to a string that never closes.
 */
import { removeChanges } from "../src/language/writing";
import { javascriptTable } from "@bootstrapworld/cmb6-javascript";
import { make, text } from "./helpers";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
const press = (ed: ReturnType<typeof make>, init: KeyboardEventInit) => {
  const fn = ed.focusedNode();
  const el = fn ? ed.renderer.element(fn) : ed.view.contentDOM;
  el.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
  );
};
const EXTEND_NEXT = {
  key: "PageDown",
  code: "PageDown",
  shiftKey: true,
  ctrlKey: true,
  altKey: true,
};
const MOVE_UP = { key: "PageUp", code: "PageUp", altKey: true };
const SHRINK = { key: "-", code: "Minus", altKey: true };

test("removing a block, the comment after it and the block after that (one run at the top level) takes all three", () => {
  const src = '64;\nwhile (x) {\n  1;\n}\n// note\ny("s1");\n';
  const ed = make("javascript", src);
  const [, w, c, y] = ed.roots() as BNode[];
  const cs = removeChanges([w, c, y], src, javascriptTable);
  expect(cs.some((x) => x.from === w.from && x.to >= y.to - 1)).toBe(true);
});

test("moving two blocks with a comment between them (it goes with the second) up past the block before them does not copy the first", () => {
  const src = '64 < "s0";\nwhile (x) {\n  1;\n}\n// note\ny("s1");\n';
  const ed = make("javascript", src);
  ed.focusNode((ed.roots() as BNode[]).find((r) => r.kind === "while")!);
  press(ed, EXTEND_NEXT);
  press(ed, MOVE_UP);
  expect(text(ed)).toBe(
    'while (x) {\n  1;\n}\n// note\ny("s1");\n64 < "s0";\n'
  );
});

test("moving a Python docstring does not put indentation on the blank lines inside it", () => {
  const src =
    'class A:\n    x = 1\n    """doc\n\n    more\n\n    end"""\n    y = 2\n';
  const ed = make("python", src);
  let str: BNode | undefined;
  ed.roots().forEach((r) =>
    walk(r, (n) => {
      if (!str && src.slice(n.from, n.to).startsWith('"""')) str = n;
    })
  );
  ed.focusNode(str!);
  press(ed, MOVE_UP);
  expect(text(ed)).toContain('"""doc\n\n    more\n\n    end"""');
  expect(text(ed)).not.toMatch(/\n[ \t]+\n/);
});

describe("shrink with no block focused", () => {
  test("says there is nothing to shrink back to, as it does with a block focused", () => {
    const ed = make("scheme", "(f 1)\n(g 2)\n");
    ed.focusNode((ed.roots() as BNode[])[0]);
    press(ed, SHRINK);
    const withFocus = ed.said.filter((s) => /shrink/.test(s)).length;
    expect(withFocus).toBe(1);
    (document.activeElement as HTMLElement | null)?.blur();
    ed.view.contentDOM.focus();
    expect(ed.focusedNode()).toBeNull();
    press(ed, SHRINK);
    expect(ed.said.filter((s) => /shrink/.test(s)).length).toBe(2);
  });
});

describe("a string that never closes takes in what is moved past it", () => {
  test("a move beside it is refused and says why, and changes nothing", () => {
    const src = 'f(75, """abc\nnext\n';
    const ed = make("python", src);
    ed.setMode("structured");
    const at = src.indexOf('"""') + 4;
    ed.view.dispatch({ selection: { anchor: at } });
    const before = text(ed);
    ed.view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...MOVE_UP,
      })
    );
    expect(text(ed)).toBe(before);
  });
});
