/** @jest-environment jsdom */
// What some blocks carry for their language's stylesheet: a colour to show, and the kind that draws a Go error check as a rail.
import { make } from "./helpers";
import { checkBlockEditor, EditorInternals } from "../src/lezer-view";

const colours = (ed: EditorInternals): [string, string][] =>
  Array.from(
    ed.view.dom.querySelectorAll<HTMLElement>(".blocks-literal-color"),
    // (the variable is on the block: its text inherits it)
    (el) => [
      el.textContent!,
      el.parentElement!.style.getPropertyValue("--blocks-color"),
    ]
  );

test("a CSS colour block, named or `#hex`, gives its value to the stylesheet, and the new one after an edit", () => {
  const ed = make(
    "css",
    "a {\n  color: red;\n  background: #336699;\n  display: block;\n}\n"
  );
  expect(colours(ed)).toEqual([
    ["red", "red"],
    ["#336699", "#336699"],
  ]);
  const at = ed.view.state.doc.toString().indexOf("red");
  ed.view.dispatch({ changes: { from: at, to: at + 3, insert: "Teal" } });
  expect(colours(ed)[0]).toEqual(["Teal", "Teal"]);
});

const kinds = (ed: EditorInternals): string[] =>
  Array.from(
    ed.view.dom.querySelectorAll(".blocks-if, .blocks-error-check"),
    (el) => (el.classList.contains("blocks-if") ? "if" : "error-check")
  );
const go = (body: string): string =>
  `package main\n\nfunc f() error {\n${body}\n\treturn nil\n}\n`;

test.each([
  ["\tif err != nil {\n\t\treturn err\n\t}", "error-check"],
  [
    '\tif err := g(); err != nil {\n\t\treturn fmt.Errorf("%w", err)\n\t}',
    "error-check",
  ],
  ["\tif readErr != nil {\n\t\treturn T{}, readErr\n\t}", "error-check"],
  // (it does more than hand the error on)
  ["\tif err != nil {\n\t\tlog(err)\n\t\treturn err\n\t}", "if"],
  ["\tif err != nil {\n\t\treturn err\n\t} else {\n\t\tg()\n\t}", "if"],
  ["\tif err == nil {\n\t\treturn err\n\t}", "if"],
  ["\tif x != nil {\n\t\treturn err\n\t}", "if"],
])("Go: %j is drawn as %s", (body, want) => {
  const ed = make("go", go(body));
  expect(kinds(ed)).toEqual([want]);
});

test("Go: a check that comes to do more is an `if` again, and back", () => {
  const ed = make("go", go("\tif err != nil {\n\t\treturn err\n\t}"));
  const at = ed.view.state.doc.toString().indexOf("\t\treturn err");
  ed.view.dispatch({ changes: { from: at, insert: "\t\tlog(err)\n" } });
  expect(kinds(ed)).toEqual(["if"]);
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.view.dispatch({ changes: { from: at, to: at + "\t\tlog(err)\n".length } });
  expect(kinds(ed)).toEqual(["error-check"]);
  expect(checkBlockEditor(ed)).toEqual([]);
});
