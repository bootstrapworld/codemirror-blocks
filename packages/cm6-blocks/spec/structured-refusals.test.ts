/** @jest-environment jsdom */
// Structured mode: the edits it will not make, and the fold gutter (input/structured-edit.ts, input/structured.ts).
import { runScopeHandlers } from "@codemirror/view";
import { undoDepth } from "@codemirror/commands";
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
const REFUSAL = "That would leave text that does not parse";

describe("an edit that would leave text that does not parse is refused", () => {
  const PROGRAM = "a + b;";
  test.each([
    ["Delete", (ed: EditorInternals) => press(ed, "Delete")],
    ["cut", (ed: EditorInternals) => clipboard(ed, "cut", "")],
  ])("%s of the operator between two operands", (_name, act) => {
    const ed = structured("javascript", PROGRAM);
    select(ed, "+");
    act(ed);
    expect(text(ed)).toBe(PROGRAM);
    expect(ed.said).toContain(REFUSAL);
    expect(undoDepth(ed.view.state)).toBe(0);
  });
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

test("in a program with a parse error, Delete says to fix that first", () => {
  const ed = structured("scheme", "(f 1)\n(g");
  select(ed, "1");
  press(ed, "Delete");
  expect(text(ed)).toBe("(f 1)\n(g");
  expect(ed.said).toContain("Fix the parse errors first");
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
