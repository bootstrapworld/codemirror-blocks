/** @jest-environment jsdom */
// Moves and deletes in `cout << a << b`: the signs that are left have a value on either side, and no line runs into a comment.
import { cppParser, cppTable } from "../src";
import {
  createBlockEditor,
  type EditorInternals,
} from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { walk } from "../../cm6-blocks/src/model/doc";
import type { BNode } from "../../cm6-blocks/src/model/types";

let ed: EditorInternals | null = null;
afterEach(() => {
  ed?.destroy();
  ed = null;
});

/** the program after `key` with the caret in `at`, in structured mode */
function pressed(line: string, at: string, key: "PageUp" | "PageDown"): string {
  const parent = document.body.appendChild(document.createElement("div"));
  const code = `int g() {\n  ${line}\n}`;
  ed = createBlockEditor(parent, code, {
    parser: cppParser as never,
    table: cppTable,
  });
  ed.setMode("structured");
  ed.view.dispatch({ selection: { anchor: code.indexOf(at) } });
  ed.view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code: key,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  return ed.view.state.doc.toString().slice("int g() {\n  ".length, -2);
}

test.each([
  // (a comment is no value: it takes no sign along. Soak seed 50127515)
  ["cout << x << /* n */ y;", "n */", "PageUp", "cout << /* n */ x << y;"],
  ["cout << x << /* n */ y;", "n */", "PageDown", "cout << x << y /* n */;"],
  // (what comes after a line comment stays below it)
  [
    "cout << x // n\n    << y\n    << z;",
    "y",
    "PageUp",
    "cout << y\n    << x // n\n    << z;",
  ],
  [
    "cout << x // n\n    << y\n    << z;",
    "y",
    "PageDown",
    "cout << x // n\n    << z\n    << y;",
  ],
  ["cout << x << y << z;", "x", "PageDown", "cout << y << x << z;"],
  // (the last comment is that of the last value, where that starts its line)
  [
    "cout << x // n\n    << y // m\n    ;",
    "x",
    "PageDown",
    "cout << y // m\n    << x // n\n    ;",
  ],
  [
    "cout << x // n\n    << y // m\n    ;",
    "y",
    "PageUp",
    "cout << y // m\n    << x // n\n    ;",
  ],
] as const)("%j, %s %s", (line, at, key, after) => {
  expect(pressed(line, at, key)).toBe(after);
});

const LAST = "int g() {\n  cout << x // n\n    << y // m\n    ;\n}";
/** what `act` makes of `LAST`, given the values of its `cout` */
function acted(act: (ed: EditorInternals, values: BNode[]) => void): string {
  const parent = document.body.appendChild(document.createElement("div"));
  ed = createBlockEditor(parent, LAST, {
    parser: cppParser as never,
    table: cppTable,
  });
  const found: BNode[] = [];
  for (const r of ed.roots())
    walk(r, (n) => void (/^[xy]$/.test(n.value ?? "") && found.push(n)));
  act(ed, found);
  expect(checkBlockEditor(ed)).toEqual([]);
  return ed.view.state.doc.toString();
}
test.each([
  [
    "a value pasted after the last",
    (e: EditorInternals, [, y]: BNode[]) => void e.pasteText(y, "z"),
    LAST.replace("\n    ;", "\n    << z\n    ;"),
  ],
  [
    "the last comment cleared",
    (e: EditorInternals, [, y]: BNode[]) => e.setComment(y, ""),
    LAST.replace(" // m", ""),
  ],
  [
    "the last value deleted, its comment not",
    (e: EditorInternals, [, y]: BNode[]) => void e.removeNodes([y]),
    LAST.replace("<< y ", ""),
  ],
])("%s", (_, act, want) => {
  expect(acted(act)).toBe(want);
});
