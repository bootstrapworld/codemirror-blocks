/** @jest-environment jsdom */
// Structured mode: the edits it will not make, and the fold gutter (input/structured-edit.ts, input/structured.ts).
import { runScopeHandlers } from "@codemirror/view";
import { undo, undoDepth } from "@codemirror/commands";
import { make, text } from "./helpers";
import { walk } from "../src/model/doc";
import { structureOf, type EditorInternals } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";

function structured(lang: string, text: string): EditorInternals {
  const ed = make(lang, text);
  ed.setMode("structured");
  return ed;
}
/** select the node whose source is `src` */
function select(ed: EditorInternals, src: string): void {
  let hit: BNode | undefined;
  structureOf(ed)
    .host.roots(ed.view.state)
    .forEach((r) =>
      walk(r, (n) => {
        if (!hit && text(ed).slice(n.from, n.to) === src) hit = n;
      })
    );
  ed.view.dispatch({ selection: { anchor: hit!.from, head: hit!.to } });
}
const press = (ed: EditorInternals, key: string) =>
  runScopeHandlers(
    ed.view,
    new KeyboardEvent("keydown", { key, bubbles: true }),
    "editor"
  );
function clipboard(ed: EditorInternals, type: string, data: string): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", {
    value: { setData: () => {}, getData: () => data },
  });
  ed.view.contentDOM.dispatchEvent(e);
  return e;
}

describe("an edit that would leave words in no block is refused", () => {
  const NO_BLOCK = "That would leave part of the program in no block";
  const OPERATOR = "Cannot delete: an operator stays between its operands";
  const EDITS: [string, (ed: EditorInternals) => unknown][] = [
    ["Delete", (ed) => press(ed, "Delete")],
    ["cut", (ed) => clipboard(ed, "cut", "")],
  ];
  test.each(
    EDITS.flatMap(([name, act]) => [
      [name, "+", "javascript", "a + b;", OPERATOR, act] as const,
      [name, "Number", "pyret", "type A = Number", NO_BLOCK, act] as const,
    ])
  )("%s of %j from %s %j", (_name, node, lang, program, why, act) => {
    const ed = structured(lang, program);
    select(ed, node);
    act(ed);
    expect(text(ed)).toBe(program);
    // (that alone is said, not that it was deleted or cut)
    expect(ed.said.slice(1)).toEqual([why]);
    expect(undoDepth(ed.view.state)).toBe(0);
  });
});

test("so is a paste of blocks, in a program that has errors already", () => {
  const program = "x := 2=";
  const ed = structured("pyret", program);
  select(ed, "x := 2");
  clipboard(ed, "paste", "2");
  // (`2=` would be no block)
  expect(text(ed)).toBe(program);
  expect(ed.said[ed.said.length - 1]).toBe(
    "That would leave part of the program in no block"
  );
  expect(undoDepth(ed.view.state)).toBe(0);
});

test("Delete of an operand leaves the blank, which parses", () => {
  const ed = structured("javascript", "a + b;");
  select(ed, "b");
  press(ed, "Delete");
  expect(text(ed)).toBe("a + ___;");
});

test("a paste over part of a node is an ordinary paste of the text", () => {
  const ed = structured("scheme", "(f 1)");
  ed.view.dispatch({ selection: { anchor: 1, head: 4 } });
  clipboard(ed, "paste", "zz");
  expect(text(ed)).toBe("(zz)");
});

test.each([
  [
    "that leaves a parse error",
    "javascript",
    'export { a } from "b";',
    "{ a }",
    'export from "b";',
  ],
  ["in a program with a parse error", "scheme", "(f 1)\n(g", "1", "(f)\n(g"],
])("Delete %s is made, and undone", (_, lang, program, node, left) => {
  const ed = structured(lang, program);
  select(ed, node);
  press(ed, "Delete");
  expect(text(ed)).toBe(left);
  undo(ed.view);
  expect(text(ed)).toBe(program);
});

test("a click in the fold gutter folds the form on that line, and another unfolds it", () => {
  const ed = structured("scheme", "(define (f x)\n  (g x))\n(h 1)");
  const click = () => {
    const marker = ed.view.dom.querySelector(
      ".cmb-struct-folds .cm-gutterElement span[title]"
    )!.parentElement!;
    marker.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    );
  };
  const folded = () => ed.view.contentDOM.querySelector(".cmb-struct-folded");
  expect(folded()).toBeNull();
  click();
  expect(folded()).not.toBeNull();
  click();
  expect(folded()).toBeNull();
  // the placeholder itself unfolds too
  click();
  folded()!.dispatchEvent(
    new MouseEvent("mousedown", { bubbles: true, cancelable: true })
  );
  expect(folded()).toBeNull();
});
