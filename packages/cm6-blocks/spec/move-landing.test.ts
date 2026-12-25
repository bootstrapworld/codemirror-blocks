/** @jest-environment jsdom */
// After a move the editor finds the moved blocks again by the places in its plan (move-plan.ts): the last one has the focus, and what was
// collapsed is still collapsed.
import type { EditorInternals } from "../src/editor/lezer-view";
import { make } from "./helpers";

const focused = (ed: EditorInternals): string => {
  const f = ed.focusedNode()!;
  return ed.view.state.doc.sliceString(f.from, f.to).trimEnd();
};
const collapsed = (ed: EditorInternals): string[] =>
  ed.renderer
    .collapsedNodes()
    .map((n) => ed.view.state.doc.sliceString(n.from, n.to));
/** the first block goes after the last one */
const firstToEnd = (ed: EditorInternals, n = 0): void => {
  const roots = ed.roots();
  ed.moveNodes([roots[n]], {
    slot: ed.slotOfNode(roots[n])!,
    index: roots.length,
  });
};

test("the comment above the block has the block's own text in it", () => {
  const ed = make("python", "# count the apples\ncount\nb\nc\n");
  ed.focusDrawn(ed.roots()[1]);
  firstToEnd(ed, 1);
  expect(ed.view.state.doc.toString()).toBe(
    "\nb\nc\n# count the apples\ncount\n"
  );
  expect(focused(ed)).toBe("count");
});

test("and then the block is still collapsed", () => {
  const ed = make("scheme", "; (f 1) is called\n(f 1)\n(g)\n(h)\n");
  ed.collapse(ed.roots()[1], true);
  firstToEnd(ed, 1);
  expect(collapsed(ed)).toEqual(["(f 1)"]);
  expect(focused(ed)).toBe("(f 1)");
});

test("the language put a `;` before the block", () => {
  const ed = make("sql", "SELECT a FROM t;\nSELECT b FROM t");
  firstToEnd(ed);
  expect(ed.view.state.doc.toString()).toBe(
    "\nSELECT b FROM t;\nSELECT a FROM t;"
  );
  expect(focused(ed)).toBe("SELECT a FROM t;");
});

test("a line that is indented less than the block stays as it is, move after move (soak seed 30115018)", () => {
  const block = "  f(\n    /* one\ntwo\n   three */\n    1\n  );";
  const ed = make("javascript", `{\n${block}\n  g();\n  h();\n}\n`);
  const list = () => ed.roots()[0].slots[0];
  for (const index of [2, 3]) {
    const slot = list();
    ed.moveNodes([slot.nodes[index - 2]], { slot, index });
  }
  expect(ed.view.state.doc.toString()).toBe(`{\n  g();\n  h();\n${block}\n}\n`);
});
