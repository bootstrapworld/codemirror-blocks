/** @jest-environment jsdom */
// What some blocks carry for their language's stylesheet: a colour to show, and the kind that draws a Go error check as a rail.
import { make } from "./helpers";
import { EditorInternals } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";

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

// (the class of each type's text is what colours it: blue numbers, green strings, maroon booleans; see core.css)
const typeClasses = (ed: EditorInternals): [string, string][] =>
  Array.from(
    ed.view.dom.querySelectorAll(
      ".blocks-type > .blocks-literal, .blocks-annotation > .blocks-literal"
    ),
    (el) => [
      el.textContent!,
      el.className.replace("blocks-literal blocks-literal-", ""),
    ]
  );

test.each([
  [
    "java",
    "class A {\n  int a;\n  Double b;\n  String c;\n  char d;\n  boolean e;\n  Server f;\n  int[] g;\n}\n",
    [
      ["int", "number"],
      ["Double", "number"],
      ["String", "string"],
      ["char", "string"],
      ["boolean", "boolean"],
      ["Server", "other"],
      ["int[]", "other"],
    ],
  ],
  [
    "csharp",
    "class A {\n  uint a;\n  System.Decimal b;\n  int? c;\n  string d;\n  char e;\n  bool f;\n  Server g;\n}\n",
    [
      ["uint", "number"],
      ["System.Decimal", "number"],
      ["int?", "number"],
      ["string", "string"],
      ["char", "string"],
      ["bool", "boolean"],
      ["Server", "other"],
    ],
  ],
  [
    "cpp",
    "int a;\nunsigned char b;\nsize_t c;\nchar d;\nstd::string e;\nbool f;\nServer g;\n",
    [
      ["int", "number"],
      ["unsigned char", "number"],
      ["size_t", "number"],
      ["char", "string"],
      ["std::string", "string"],
      ["bool", "boolean"],
      ["Server", "other"],
    ],
  ],
  [
    "pyret",
    "a :: Number = 1\nb :: NumInteger = 1\nc :: String = 'c'\nd :: Boolean = true\ne :: Tree = f\n",
    [
      ["Number", "number"],
      ["NumInteger", "number"],
      ["String", "string"],
      ["Boolean", "boolean"],
      ["Tree", "other"],
    ],
  ],
  [
    "go",
    "package main\n\nvar a int\nvar b float64\nvar c string\nvar d bool\nvar e Server\n",
    [
      ["int", "int"],
      ["float64", "float"],
      ["string", "string"],
      ["bool", "bool"],
      ["Server", "user"],
    ],
  ],
  [
    "rust",
    "fn f(a: i32, b: f64, c: String, d: char, e: bool, g: Server) {}\n",
    [
      ["i32", "int"],
      ["f64", "float"],
      ["String", "string"],
      ["char", "string"],
      ["bool", "bool"],
      ["Server", "user"],
    ],
  ],
] as [string, string, [string, string][]][])(
  "%s: a type block carries its family",
  (language, source, want) => {
    const ed = make(language, source);
    expect(typeClasses(ed)).toEqual(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  }
);

test("a type that is edited into another family takes its colour", () => {
  const ed = make("java", "class A {\n  int a;\n}\n");
  const at = ed.view.state.doc.toString().indexOf("int");
  ed.view.dispatch({ changes: { from: at, to: at + 3, insert: "String" } });
  expect(typeClasses(ed)).toEqual([["String", "string"]]);
  expect(checkBlockEditor(ed)).toEqual([]);
});
