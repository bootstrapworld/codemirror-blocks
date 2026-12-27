/** @jest-environment jsdom */
/*
 * The first block of a list whose brackets are the block's own (`{}`, the body of an `enum`; `()`, the bindings of a WeScheme `let`): the tree
 * has nothing between them that says whose they are. Java's `enum` has two lists in one pair: constants, and members after a `;`.
 * And three more that had no place: the default name of a JavaScript `import {}`, the bindings of a Pyret `for`, the parameters of a C++ lambda.
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import { all, make, text } from "./helpers";

type Editor = ReturnType<typeof make>;
const listOf = (ed: Editor, kind: string, name: string) =>
  all(ed)
    .filter((n) => n.kind === kind)
    .flatMap((n) => n.slots)
    .find((s) => s.name === name)!;

/** language, program, the block and its list, what is put in, and the program then */
const CASES: [string, string, string, string, string, string][] = [
  ...["java", "csharp"].flatMap((lang) =>
    [
      ["enum E {}", "enum E {Y}"],
      ["enum E { }", "enum E { Y }"],
      ["enum E {\n}", "enum E {\nY}"],
      ["enum E {/* c */}", "enum E {/* c */ Y}"],
      ["enum E {\n  // c\n}", "enum E {\n  // c\n  Y\n}"],
    ].map(
      ([program, want]) =>
        [lang, program, "enumbody", "constants", "Y", want] as (typeof CASES)[0]
    )
  ),
  ["java", "enum E {}", "enumbody", "constants", "Y, Z(1)", "enum E {Y, Z(1)}"],
  // members with no constants, and constants with no members
  ["java", "enum E { ; }", "enumbody", "constants", "Y", "enum E { Y ; }"],
  [
    "java",
    "enum E { ; int x; }",
    "enumbody",
    "constants",
    "Y",
    "enum E { Y ; int x; }",
  ],
  ["java", "enum E {}", "enumbody", "members", "int y;", "enum E { ; int y;}"],
  [
    "java",
    "enum E { A }",
    "enumbody",
    "members",
    "void f() {}",
    "enum E { A; void f() {} }",
  ],
  // (the last comma stays with the constants)
  [
    "java",
    "enum E { A, B, }",
    "enumbody",
    "members",
    "int y;",
    "enum E { A, B,; int y; }",
  ],
  [
    "java",
    "enum E { A /* , */, }",
    "enumbody",
    "members",
    "int y;",
    "enum E { A /* , */,; int y; }",
  ],
  // (and a comment with the constant it is about)
  [
    "java",
    "enum E {\n  A,\n  B // b\n}",
    "enumbody",
    "members",
    "int y;",
    "enum E {\n  A,\n  B; // b\n  int y;\n}",
  ],
  [
    "java",
    "enum E {\n  // c\n}",
    "enumbody",
    "members",
    "int y;",
    "enum E {\n  // c\n  ; int y;\n}",
  ],
  // the `;` alone is a block too
  [
    "java",
    "enum E { A; }",
    "classbody",
    "body",
    "int y;",
    "enum E { A; int y; }",
  ],
  ["wescheme", "(let () 1)", "bindings", "items", "(a 1)", "(let ((a 1)) 1)"],
  [
    "wescheme",
    "(let (#| c |#) 1)",
    "bindings",
    "items",
    "(a 1)",
    "(let (#| c |# (a 1)) 1)",
  ],
  ...[
    ['import {} from "m";', 'import d, {} from "m";'],
    ['import { a, b as c } from "m";', 'import d, { a, b as c } from "m";'],
    ['import /* c */ {} from "m";', 'import /* c */ d, {} from "m";'],
  ].map(
    ([program, want]) =>
      ["javascript", program, "import", "names", "d", want] as (typeof CASES)[0]
  ),
  ...[
    ["for fold(): 1 end", "for fold(x from 1): 1 end"],
    ["for lists.each() -> A: 1 end", "for lists.each(x from 1) -> A: 1 end"],
    ["for fold(#| ) |#): 1 end", "for fold(#| ) |# x from 1): 1 end"],
    ["for fold( # )\n  ): 1 end", "for fold( # )\n  x from 1): 1 end"],
  ].map(
    ([program, want]) =>
      ["pyret", program, "for", "binds", "x from 1", want] as (typeof CASES)[0]
  ),
  ...[
    ["auto f = []() { g(); };", "auto f = [](int a) { g(); };"],
    // (no parentheses at all)
    ["auto f = [] { g(); };", "auto f = [](int a) { g(); };"],
    ["auto f = [&]() -> int { g(); };", "auto f = [&](int a) -> int { g(); };"],
    [
      "auto f = [b = g()]() mutable {};",
      "auto f = [b = g()](int a) mutable {};",
    ],
    // (those of a lambda in it are not its own)
    [
      "auto f = [] { auto g = [](int b) {}; };",
      "auto f = [](int a) { auto g = [](int b) {}; };",
    ],
    ["auto f = [](/* c */) {};", "auto f = [](/* c */ int a) {};"],
  ].map(
    ([program, want]) =>
      ["cpp", program, "lambda", "params", "int a", want] as (typeof CASES)[0]
  ),
];

test.each(CASES)(
  "%s: %j, its %s.%s: %s",
  (lang, program, kind, name, snippet, want) => {
    const ed = make(lang, program);
    const slot = listOf(ed, kind, name);
    expect(slot.nodes.filter((n) => n.kind !== "comment")).toEqual([]);
    expect(ed.hasPlace(slot)).toBe(true);
    expect(ed.refuseInsert(slot, slot.nodes.length, snippet)).toBeNull();
    ed.insertText(slot, slot.nodes.length, snippet);
    expect(text(ed)).toBe(want);
    // (it is in the list it was put into, and nothing is damaged)
    const now = listOf(ed, kind, name).nodes.map((n) =>
      want.slice(n.from, n.to)
    );
    expect(now.join(" ")).toContain(snippet.split(", ")[0]);
    expect(all(ed).some((n) => n.kind === "error")).toBe(false);
    expect(checkBlockEditor(ed)).toEqual([]);
    undo(ed.view);
    expect(text(ed)).toBe(program);
  }
);

test.each(["java", "csharp"])(
  "%s: the last constant is moved to an empty enum, and back",
  (lang) => {
    const ed = make(lang, "enum E {A}\n\nenum F {}\n");
    const bodies = () => all(ed).filter((n) => n.kind === "enumbody");
    const constants = (i: number) =>
      bodies()[i].slots.find((s) => s.name === "constants")!;
    ed.moveNodes([constants(0).nodes[0]], { slot: constants(1), index: 0 });
    expect(text(ed)).toBe("enum E {}\n\nenum F {A}\n");
    ed.moveNodes([constants(1).nodes[0]], { slot: constants(0), index: 0 });
    expect(text(ed)).toBe("enum E {A}\n\nenum F {}\n");
    expect(checkBlockEditor(ed)).toEqual([]);
  }
);

describe("the default name of a JavaScript import", () => {
  const drawn = (ed: Editor) =>
    ed.view.contentDOM.querySelector("[role=treeitem]")!.textContent;
  test.each([
    ['import d from "m";', 'import ___ from "m";'],
    ['import d, { a } from "m";', 'import { a } from "m";'],
    ['import d /* c */, { a } from "m";', 'import /* c */ { a } from "m";'],
  ])("%s: it is a block, and is taken out with its comma", (program, want) => {
    const ed = make("javascript", program);
    expect(drawn(ed)).toMatch(/^importc?d/);
    const [d] = listOf(ed, "import", "names").nodes;
    expect(program.slice(d.from, d.to)).toBe("d");
    ed.removeNodes([d]);
    expect(text(ed)).toBe(want);
    expect(all(ed).some((n) => n.kind === "error")).toBe(false);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("the name after `as` is not one, and no other goes before a `*`", () => {
    const ed = make("javascript", 'import * as b from "m";');
    expect(listOf(ed, "import", "alias").nodes).toHaveLength(1);
    expect(listOf(ed, "import", "names").nodes).toHaveLength(0);
    expect(ed.hasPlace(listOf(ed, "import", "names"))).toBe(false);
  });

  test("the braces stay when all in them goes", () => {
    const ed = make("javascript", 'import { a } from "m";');
    ed.removeNodes([listOf(ed, "import", "group").nodes[0]]);
    expect(text(ed)).toBe('import {} from "m";');
  });
});

// (a pattern that can read `//////` as one comment or as three takes twice as long with every pair of slashes: minutes, for a line of 50)
test.each([
  ["java", "enum E {\n  A //$\n}", "//"],
  ["java", "enum E {\n  A /*$*/\n}", "/* */"],
  ["javascript", 'import d //$\n  from "m";', "//"],
  ["javascript", 'import d /*$*/ from "m";', "/* */"],
  ["pyret", "for fold( #$\n", "#"],
  ["pyret", "for fold(#|$|#", "#| |#"],
])("%s: %j with a long ruler takes no time", (lang, program, sign) => {
  const ed = make(
    lang,
    program.replace("$", () => sign.repeat(40))
  );
  const start = Date.now();
  for (const n of all(ed)) {
    for (const s of n.slots) ed.hasPlace(s);
    ed.refuseInsert(n.slots[0] ?? n.slot, 0, "x");
  }
  const d = all(ed).find((n) => n.slot?.name === "names");
  if (d) ed.removeNodes([d]);
  expect(Date.now() - start).toBeLessThan(2000);
});
