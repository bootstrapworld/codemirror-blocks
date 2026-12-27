/** @jest-environment jsdom */
/*
 * Several parts of the text that make one block (`groups` in a table row: the words of a CSS value between two commas, a Python dict entry, an
 * `import x as y`, a JavaScript declarator) with a comment between two of them: the comment is in that block, not beside it in the list. As one of
 * the list it was between two blocks it is inside of, and the text of a move or a removal was cut from the wrong place. Soak seed 474101.
 */
import { make } from "./helpers";
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";

const all = (ed: EditorInternals): BNode[] => {
  const out: BNode[] = [];
  const walk = (n: BNode): void => {
    out.push(n);
    n.slots.forEach((s) => s.nodes.forEach(walk));
  };
  ed.roots().forEach(walk);
  return out;
};
const textOf = (ed: EditorInternals, n: BNode): string =>
  ed.view.state.sliceDoc(n.from, n.to);
function find(ed: EditorInternals, src: string): BNode {
  const n = all(ed).find((x) => textOf(ed, x) === src);
  if (!n) throw new Error(`no block \`${src}\``);
  return n;
}

const CSS = "a { b: w, x /* c */ y, z; }\n";
const DICT = "d = {a: 1, b: # c\n  2, e: 3}\n";
const IMPORT = "from m import (a, b # c\n  as d, e)\n";
const LET = "let a = 1, b /* c */ = 2, d = 3;\n";

test("the comment is in the block, not beside it", () => {
  const ed = make("css", CSS);
  const block = find(ed, "x /* c */ y");
  const [c, ...more] = all(ed).filter((n) => n.kind === "comment");
  expect(more).toEqual([]);
  expect(textOf(ed, c)).toBe("/* c */");
  expect(ed.parentOfNode(c)).toBe(block);
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
});

test("a comment after the last part is beside the block, as after any block", () => {
  const ed = make("css", "a { b: w, x y/* c */, z; }\n");
  const [c] = all(ed).filter((n) => n.kind === "comment");
  expect(ed.parentOfNode(c)).toBe(ed.parentOfNode(find(ed, "x y")));
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
});

// (as in every block with no list, `{a: /* c *\/ 1}`: it is no block, and the part next to it shows it)
test.each([
  ["python", DICT, "b: # c\n  2", "2"],
  ["python", IMPORT, "b # c\n  as d", "b"],
  ["javascript", LET, "b /* c */ = 2", "b"],
])(
  "%s, %j: in %j, which has no list, it is the comment of %j",
  (lang, text, src, part) => {
    const ed = make(lang, text);
    expect(all(ed).filter((n) => n.kind === "comment")).toEqual([]);
    const [n, ...more] = all(ed).filter((x) => ed.commentsOf(x).length);
    expect(more).toEqual([]);
    expect(textOf(ed, n)).toBe(part);
    expect(ed.parentOfNode(n)).toBe(find(ed, src));
    const el = ed.renderer.element(n);
    expect(el.querySelector(":scope > .blocks-comment")?.textContent).toBe("c");
    expect(el.getAttribute("aria-label")).toMatch(/, with comment: c$/);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  }
);

test.each([
  ["css", CSS, "x /* c */ y", "a { b: w, z; }\n"],
  ["css", CSS, "w", "a { b: x /* c */ y, z; }\n"],
  ["css", CSS, "z", "a { b: w, x /* c */ y; }\n"],
  ["python", DICT, "b: # c\n  2", "d = {a: 1, e: 3}\n"],
  ["python", DICT, "a: 1", "d = {b: # c\n  2, e: 3}\n"],
  ["python", IMPORT, "b # c\n  as d", "from m import (a, e)\n"],
  ["javascript", LET, "b /* c */ = 2", "let a = 1, d = 3;\n"],
])("%s, %j without %j", (lang, text, src, want) => {
  const ed = make(lang, text);
  ed.removeNodes([find(ed, src)]);
  expect(ed.view.state.doc.toString()).toBe(want);
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
});

// (the lines of a moved block are indented as the line it comes to)
test.each([
  ["css", CSS, "x /* c */ y", "a { b: w, z, x /* c */ y; }\n"],
  ["css", CSS, "w", "a { b: x /* c */ y, w, z; }\n"],
  ["python", DICT, "b: # c\n  2", "d = {a: 1, e: 3, b: # c\n    2}\n"],
  [
    "python",
    IMPORT,
    "b # c\n  as d",
    "from m import (a, e, b # c\n    as d)\n",
  ],
  ["javascript", LET, "b /* c */ = 2", "let a = 1, d = 3, b /* c */ = 2;\n"],
])("%s, %j: %j moves down", (lang, text, src, want) => {
  const ed = make(lang, text);
  ed.focusDrawn(find(ed, src));
  document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "PageDown",
      code: "PageDown",
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  expect(ed.view.state.doc.toString()).toBe(want);
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
});
