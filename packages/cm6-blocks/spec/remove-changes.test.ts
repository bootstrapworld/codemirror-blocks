// What taking blocks out of their lists changes in the text (`removeChanges`, src/language/writing.ts), worked out from the text alone: there is
// an editor only at the end, for the lists that cannot be empty.
import { undo } from "@codemirror/commands";
import { applyChanges } from "../src/feedback/activity";
import { lezerLanguage } from "../src/language/lezer";
import { removeChanges } from "../src/language/writing";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { checkBlockEditor } from "../src/editor/check";
import { all, make, text as textOf } from "./helpers";
import { LANGUAGES } from "./languages";

/** the changes that remove the blocks of `text` that read `what` (the outermost of each, `x#2` for the second one) */
function changes(lang: string, text: string, what: string[]) {
  const entry = LANGUAGES.find((l) => l.id === lang)!;
  const parser = entry.parser as Parameters<typeof lezerLanguage>[0];
  const all: BNode[] = [];
  for (const r of lezerLanguage(parser, entry.table).parse(text))
    walk(r, (n) => void all.push(n));
  const blocks = what.map((w) => {
    const [, src, nth] = /^([^]*?)(?:#(\d))?$/.exec(w)!;
    const found = all.filter((n) => text.slice(n.from, n.to).trim() === src);
    const n = found[nth ? +nth - 1 : 0];
    if (!n) throw new Error(`no block \`${w}\``);
    return n;
  });
  return removeChanges(blocks, text, entry.table);
}
const without = (lang: string, text: string, what: string[]): string =>
  applyChanges(text, changes(lang, text, what));

test.each<[string, string, string, string[], string]>([
  // a block of the list stays after the run
  ["the first goes with its comma", "python", "f(a, b, c)", ["a"], "f(b, c)"],
  ["one in the middle", "python", "f(a, b, c)", ["b"], "f(a, c)"],
  ["neighbours are one run", "python", "f(a, b, c)", ["a", "b"], "f(c)"],
  ["two runs", "python", "f(a, b, c, d)", ["a", "c"], "f(b, d)"],
  ["in any order", "python", "f(a, b, c, d)", ["c", "a"], "f(b, d)"],
  ["no commas", "scheme", "(+ 1 2 3)", ["2"], "(+ 1 3)"],
  // the run is the end of the list
  ["the last takes the comma before", "python", "f(a, b)", ["b"], "f(a)"],
  ["the last two", "python", "f(a, b, c)", ["b", "c"], "f(a)"],
  ["never `(+ 1 )`", "scheme", "(+ 1 2)", ["2"], "(+ 1)"],
  // the run is the whole list
  ["nothing between the brackets", "python", "f(a, b)", ["a", "b"], "f()"],
  ["nor the lines there", "python", "f(\n    a,\n    b,\n)", ["a", "b"], "f()"],
  ["the blank before it goes", "scheme", "(h 4)", ["4"], "(h)"],
])("%s", (_name, lang, text, what, want) => {
  expect(without(lang, text, what)).toBe(want);
});

describe("statements that own their line break", () => {
  const body = "def f():\n    a = 1\n    b = 2\n    c = 3\n";
  test("the first of a body", () => {
    expect(without("python", body, ["a = 1"])).toBe(
      "def f():\n    b = 2\n    c = 3\n"
    );
  });
  test("the last of a body leaves no blank line", () => {
    expect(without("python", body, ["c = 3"])).toBe(
      "def f():\n    a = 1\n    b = 2\n"
    );
  });
  test("compound statements at the end go with their whole lines, as one change", () => {
    const text =
      "def f():\n    a = 1\n    if x:\n        b\n    while y:\n        c\n";
    const what = ["if x:\n        b", "while y:\n        c"];
    expect(changes("python", text, what)).toEqual([
      { from: text.indexOf("    if"), to: text.length, insert: "" },
    ]);
    expect(without("python", text, what)).toBe("def f():\n    a = 1\n");
  });
});

describe("line breaks and blanks", () => {
  test("a statement after a compound one, which ends in a line break of its own, takes its line", () => {
    const text = "if a:\n    for x in y:\n        b\n    c\n";
    expect(without("python", text, ["c"])).toBe(
      "if a:\n    for x in y:\n        b\n"
    );
  });
  test("the only statement of a body leaves its indentation (a blank goes there)", () => {
    expect(without("python", "def f():\n    a\n", ["a"])).toBe(
      "def f():\n    \n"
    );
  });
  test("what a comment kept apart is still apart", () => {
    expect(without("html", "<p>a<!-- c --><b></b></p>", ["<!-- c -->"])).toBe(
      "<p>a <b></b></p>"
    );
  });
  test("nothing is put after a comma or a bracket", () => {
    const text = "[1,/* c */ 2, 3];";
    expect(without("javascript", text, ["/* c */", "2"])).toBe("[1,3];");
    expect(without("javascript", "[/* c */ 2];", ["/* c */"])).toBe("[2];");
  });
});

describe("a line that goes on after a `\\`", () => {
  test.each<[string, string, string[], string]>([
    ["python", "f(\\\n    aa)", ["aa"], "f()"],
    ["python", "f(\\\n    aa\\\n)", ["aa"], "f()"],
    ["python", "[\\\n  \\\n    aa, bb]", ["aa", "bb"], "[]"],
    ["python", "f(aa, \\\n    bb)", ["bb"], "f(aa)"],
    ["python", "f(aa \\\n    , bb)", ["bb"], "f(aa)"],
    ["python", "f(aa, \\\n    bb)", ["aa"], "f(bb)"],
    ["python", "f(aa, \\\n    bb, cc)", ["bb"], "f(aa, \\\n    cc)"],
    ["python", "del aa, \\\n    bb\n", ["bb"], "del aa\n"],
    [
      "python",
      "def f(aa=\\\n    bb):\n    pass\n",
      ["bb"],
      "def f(aa):\n    pass\n",
    ],
    ["cpp", "int x = f(\\\n    aa);", ["aa"], "int x = f();"],
    ["cpp", "int x = f(aa, \\\n    bb);", ["bb"], "int x = f(aa);"],
  ])("the `\\` goes with the blanks (%s, %j)", (lang, text, what, want) => {
    expect(without(lang, text, what)).toBe(want);
  });
  test("one in a string stays", () => {
    expect(without("python", 'f("a\\\nb", cc)', ["cc"])).toBe('f("a\\\nb")');
  });
});

describe("a part written with a sign of its own", () => {
  test("a default value goes with its `=`", () => {
    expect(without("python", "def f(a=1, b=2):\n    pass\n", ["1"])).toBe(
      "def f(a, b=2):\n    pass\n"
    );
  });
  test("an annotation goes with its `:`", () => {
    expect(without("python", "def f(a: int = 2):\n    pass\n", ["int"])).toBe(
      "def f(a = 2):\n    pass\n"
    );
    expect(without("pyret", "fun f(a :: Number): a end", ["Number"])).toBe(
      "fun f(a): a end"
    );
  });
});

describe("the sign a part is written with", () => {
  test.each<[string, string, string, string]>([
    ["javascript", "let y = 5;", "5", "let y;"],
    ["javascript", "class A extends B {}", "B", "class A {}"],
    ["javascript", "if (a) { b } else { c }", "{ c }", "if (a) { b }"],
    ["javascript", "if (a) { b }\nelse { c }\nd", "{ c }", "if (a) { b }\nd"],
    ["python", "def f(a) -> int:\n    pass\n", "int", "def f(a):\n    pass\n"],
    ["rust", "fn f() -> i32 { 1 }", "i32", "fn f() { 1 }"],
    ["sql", "select a from t join u on x", "x", "select a from t join u"],
    ["go", "var x int = 5", "5", "var x int"],
  ])("goes with it (%s, %s)", (lang, text, what, want) => {
    expect(without(lang, text, [what])).toBe(want);
  });
  test("stays where something else is between the two", () => {
    expect(without("python", "def f(a=(1)):\n    pass\n", ["1"])).toBe(
      "def f(a=()):\n    pass\n"
    );
  });
  test("stays before a word that stays (Python's `yield`)", () => {
    expect(without("python", "x = yield z\n", ["z"])).toBe("x = yield\n");
  });
  test("goes, where only a comment is between the two", () => {
    for (const [source, want] of [
      ["let y = /* c */ 5;", "let y /* c */;"],
      ["let y = // c\n  5;", "let y // c\n  ;"],
      ["let y = /* c */ // d\n  5;", "let y /* c */ // d\n  ;"],
    ])
      expect(without("javascript", source, ["5"])).toBe(want);
    // (a bracket after the comment)
    expect(without("javascript", "let y = /* c */ (5);", ["5"])).toBe(
      "let y = /* c */ ();"
    );
  });
  test("stays where the empty list is written with it too (Pyret's `extend`)", () => {
    const text = "extend t using x: y: x + 1 end";
    expect(without("pyret", text, ["y: x + 1"])).toBe("extend t using x: end");
  });
});

describe("a comment that stays, between the last blocks of a list", () => {
  // (what follows a line comment on its line would be part of it, a closing bracket too)
  test.each<[string, string, string, string]>([
    ["python", "f(a, # c\n  b)", "b", "f(a # c\n  )"],
    ["python", "f(# c\n  b)", "b", "f(# c\n  )"],
    ["python", "f(a, # c\n  b\n)", "b", "f(a # c\n)"],
    ["python", "f(a # c\n  , b)", "b", "f(a # c\n  )"],
    ["python", "[a, # c\n  b, # d\n  e]", "e", "[a, # c\n  b # d\n  ]"],
    ["scheme", "(f a ; c\n b)", "b", "(f a ; c\n )"],
    ["lua", "f(a, -- c\n  b)", "b", "f(a -- c\n  )"],
    ["lua", "f(a, --[[ c ]] b)", "b", "f(a --[[ c ]])"],
    [
      "java",
      "class A { int x = f(a, /* c */ b); }",
      "b",
      "class A { int x = f(a /* c */); }",
    ],
    ["javascript", "{ f(); // c\n  g(); }", "g();", "{ f(); // c\n   }"],
  ])("%s: %s without %s", (lang, text, what, want) => {
    expect(without(lang, text, [what])).toBe(want);
  });
  test("the comma before it stays where the list ended in one", () => {
    expect(without("python", "[a, # c\n  b,\n]", ["b"])).toBe("[a, # c\n]");
    expect(without("python", "[a, # c\n  b,]", ["b"])).toBe("[a, # c\n  ]");
  });
  test("and in Go, where a line cannot end without one", () => {
    const text = "func f() { g(a, // c\n\tb) }";
    expect(without("go", text, ["b"])).toBe("func f() { g(a, // c\n\t) }");
  });
  test("a comment after the last block, which goes: the comma before that goes too", () => {
    expect(without("java", "class A { int x = f(a, b /* c */); }", ["b"])).toBe(
      "class A { int x = f(a /* c */); }"
    );
  });
  test("the blocks after the comment that stay keep their comma", () => {
    expect(without("python", "f(a, # c\n  b, d)", ["b"])).toBe(
      "f(a, # c\n  d)"
    );
  });
});

describe("the parts of a slice", () => {
  test.each<[string, string[], string]>([
    ["x[1:2]", ["1"], "x[:2]"],
    ["x[1:2]", ["2"], "x[1:]"],
    ["x[1:2, 3]", [":"], "x[1, 2, 3]"],
    ["x[1:2, 3]", ["2"], "x[1:3]"],
    ["x[1, 2, 3]", ["2"], "x[1, 3]"],
    ["x[ : ]", [":"], "x[]"],
  ])("%s without %j", (text, what, want) => {
    expect(without("python", text, what)).toBe(want);
  });
});

describe("what is not the list's to take", () => {
  test("a comment between the blocks stays", () => {
    const text = "f(a, // one\n  b);";
    expect(without("javascript", text, ["b"])).toContain("// one");
    expect(without("javascript", text, ["a"])).toContain("// one");
  });
  test("brackets that are not a block stay", () => {
    expect(without("python", "f((a), b)", ["a"])).toBe("f((), b)");
    expect(without("python", "f(a, (b))", ["b"])).toBe("f(a, ())");
    expect(without("python", "x = 1 - (y)", ["-", "y"])).toBe("x = 1 ()");
  });
  test("a comment inside the block that goes is not a block after it", () => {
    const text = "a { color: b /* c */ red, 3px; }";
    expect(without("css", text, ["b /* c */ red"])).toBe("a { color: 3px; }");
  });
  test("a comment inside the block before it goes alone", () => {
    const text = "a { transition: opacity 1s, color /* c */ 2s; }";
    expect(without("css", text, ["/* c */"])).toBe(
      "a { transition: opacity 1s, color 2s; }"
    );
  });
  test("a comma that is a block of its own stays (a text that does not parse)", () => {
    expect(without("csharp", "B,\n// note\nx => 1;", ["B"])).toBe(
      ",\n// note\nx => 1;"
    );
  });
  test("a stray sign in a text that does not parse stays", () => {
    expect(without("json", "[1, ; 2]", ["1"])).toContain(";");
    expect(without("json", "[1, ; 2]", ["2"])).toContain(";");
  });
});

describe("top-level blocks", () => {
  test("only the text of the block goes: its line stays", () => {
    expect(without("scheme", "(f 1)\n(g 2)\n(h 3)", ["(g 2)"])).toBe(
      "(f 1)\n\n(h 3)"
    );
  });
  test("one of two blanks around it goes", () => {
    expect(without("scheme", "a b c", ["b"])).toBe("a c");
    expect(without("scheme", "a b c", ["a"])).toBe("b c");
    expect(without("scheme", "a b c", ["a", "b", "c"])).toBe("");
  });
  test("with blocks of a list at the same time", () => {
    expect(without("scheme", "(f 1 2)\nx", ["x", "1"])).toBe("(f 2)\n");
  });
});

describe("the parts of a `for` each have a place", () => {
  const whole = "for (int i = 0; i < 3; i++, j--) {}";
  const java = (loop: string) => `class A { void m() { ${loop} } }`;
  test.each([
    [["int i = 0;"], "for (; i < 3; i++, j--) {}"],
    [["i < 3"], "for (int i = 0;; i++, j--) {}"],
    [["i++"], "for (int i = 0; i < 3; j--) {}"],
    [["j--"], "for (int i = 0; i < 3; i++) {}"],
    [["i++", "j--"], "for (int i = 0; i < 3;) {}"],
    [["int i = 0;", "i++"], "for (; i < 3; j--) {}"],
  ])("without %j", (what, want) => {
    expect(without("java", java(whole), what)).toBe(java(want));
  });
});

test("a field of a Lua table goes with the `;` after it", () => {
  expect(without("lua", "t = {1; 2; 3}", ["2"])).toBe("t = {1; 3}");
});

describe("a list that is emptied leaves a program that parses", () => {
  /** language, program, the slot that is emptied (the first of that name with something in it), and the program then */
  const CASES: [string, string, string, string][] = [
    [
      "csharp",
      "class A { int P { get => 1; } }",
      "body#4",
      "class A { int P { get; } }",
    ],
    [
      "rust",
      "fn f() { if let A = x {} }",
      "value",
      "fn f() { if let A = ___ {} }",
    ],
    [
      "csharp",
      "class A { void M() { x?.C(d); } }",
      "object",
      "class A { void M() { C(d); } }",
    ],
    ["css", "a { color: red; }", "body", "a { }"],
    ["css", "a {\n  color: red;\n  top: 0\n}", "body", "a {\n\n}"],
    ["css", "a { b: c 1s, d 2s; }", "value#2", "a { b: ___, d 2s; }"],
    [
      "css",
      "@supports (a: b) { c { d: e } }",
      "query",
      "@supports (___: ___) { c { d: e } }",
    ],
    ["rust", "use a::b;", "path", "use ___;"],
    ["rust", "pub use a::{b, c};", "path", "pub use ___;"],
    [
      "rust",
      "fn f() { for i in 0..9 {} }",
      "parts",
      "fn f() { for i in ___ {} }",
    ],
    ["pyret", "check: 1 is 2 end", "rest", "check: 1 is ... end"],
    [
      "pyret",
      "check:\n  f(1) raises 'x'\nend",
      "rest",
      "check:\n  f(1) raises ...\nend",
    ],
    ["pyret", "x :: List<A> = 1", "args", "x :: List<___> = 1"],
    ["pyret", "f<A, B>(1)", "types", "f<___>(1)"],
    ["pyret", "data D<T>: | a end", "names", "data D<___>: | a end"],
    ["pyret", "import a, b from c", "names", "import ___ from c"],
    ["pyret", "import file('a') as c", "args", 'import file("") as c'],
    ["pyret", "spy: x end", "fields", "spy: ___ end"],
    ["pyret", "select a, b from t end", "columns", "select ___ from t end"],
    ["pyret", "extract a from t end", "columns", "extract ___ from t end"],
    [
      "pyret",
      "order t: a ascending end",
      "orders",
      "order t: ___ ascending end",
    ],
    ["pyret", "let a = 1, b = 2: a end", "binds", "let ___ = ...: a end"],
    ["pyret", "letrec a = 1: a end", "binds", "letrec ___ = ...: a end"],
    ["pyret", "type-let A = B: 1 end", "binds", "type-let ___ = ___: 1 end"],
    ["pyret", "type-let A = B: 1 end", "value", "type-let A = ___: 1 end"],
    ["pyret", "type A = B", "value", "type A = ___"],
    ["pyret", "newtype A as B", "name", "newtype ___ as B"],
    ["pyret", "newtype A as B", "as", "newtype A as ___"],
    ["pyret", "x :: A%(p) = 1", "pred", "x :: A%(___) = 1"],
    ["pyret", "x := 1", "target", "___ := 1"],
    ["pyret", "x :: (A, B -> C)", "types", "x :: (-> ___)"],
    ["pyret", "x :: ( -> C)", "types", "x :: ( -> ___)"],
    ["pyret", "f :: A -> C", "types", "f :: -> ___"],
    ["pyret", "{1; 2}", "items", "{...}"],
    ["pyret", "{a; b} = {1; 2}", "parts", "{___} = {1; 2}"],
    ["pyret", "x :: {A; B} = 1", "types", "x :: {___} = 1"],
    [
      "sql",
      "INSERT INTO t (a) VALUES (1), (2);",
      "source",
      "INSERT INTO t (a) VALUES (___);",
    ],
    [
      "sql",
      "INSERT INTO t VALUES (1), (2);",
      "rows",
      "INSERT INTO t VALUES (___);",
    ],
    [
      "sql",
      "UPDATE t SET a = 1 WHERE c;",
      "clauses",
      "UPDATE t SET ___ = ___;",
    ],
    [
      "sql",
      "UPDATE t SET a = 1, b = 2 WHERE c;",
      "assignments",
      "UPDATE t SET ___ = ___ WHERE c;",
    ],
    [
      "sql",
      "CREATE TABLE t (a INTEGER, b TEXT);",
      "columns",
      "CREATE TABLE t (___ INTEGER);",
    ],
    [
      "sql",
      "SELECT CASE a WHEN 1 THEN 2 ELSE 3 END;",
      "whens",
      "SELECT CASE a WHEN ___ THEN ___ ELSE 3 END;",
    ],
    [
      "sql",
      "SELECT a FROM (SELECT 1) AS b;",
      "clauses#2",
      "SELECT a FROM (SELECT ___) AS b;",
    ],
    [
      "sql",
      "SELECT a FROM t WHERE a > 1;",
      "parts",
      "SELECT a FROM t WHERE ___;",
    ],
    [
      "sql",
      "SELECT a FROM t WHERE a IN (1, 2);",
      "parts",
      "SELECT a FROM t WHERE ___;",
    ],
    [
      "sql",
      "SELECT a FROM t WHERE a IS NULL;",
      "parts",
      "SELECT a FROM t WHERE ___;",
    ],
    ["sql", "SELECT -a FROM t;", "parts", "SELECT ___ FROM t;"],
    [
      "java",
      "class A { int x = a.b(c); }",
      "object",
      "class A { int x = b(c); }",
    ],
    [
      "java",
      "class A { void m() { a.b()\n    .c(d); } }",
      "object",
      "class A { void m() { c(d); } }",
    ],
    [
      "java",
      "class A { void m() { try (R r = f()) {} } }",
      "type#2",
      "class A { void m() { try (___ r = f()) {} } }",
    ],
    ["java", "class A { R x = B::c; }", "name#3", "class A { R x = B::___; }"],
    [
      "csharp",
      "class A { void M() { B.C(d); } }",
      "object",
      "class A { void M() { C(d); } }",
    ],
    ["csharp", "using a = b.c;", "alias", "using b.c;"],
    [
      "csharp",
      "class A { int P { get { return 1; } } }",
      "accessors",
      "class A { int P { get; } }",
    ],
    [
      "csharp",
      "class A { int P { get; set; } }",
      "body#3",
      "class A { int P { get; } }",
    ],
    [
      "csharp",
      "class A { int P { get { return 1; } } }",
      "body#4",
      "class A { int P { get ; } }",
    ],
    [
      "csharp",
      "class A { void M() { try {} catch (E e) when (c) {} } }",
      "filter",
      "class A { void M() { try {} catch (E e) when (___) {} } }",
    ],
    [
      "csharp",
      "class A { int x = new int[1]; }",
      "size",
      "class A { int x = new int[___]; }",
    ],
    [
      "csharp",
      "class A { int x = default(int); }",
      "type#2",
      "class A { int x = default(___); }",
    ],
    [
      "csharp",
      "class A { int x = y switch { 1 => 2 }; }",
      "pattern",
      "class A { int x = y switch { ___ => 2 }; }",
    ],
    [
      "java",
      "class A { void m() { for (int i = 0; i < 3; i++) {} } }",
      "parts",
      "class A { void m() { for (;;) {} } }",
    ],
    [
      "csharp",
      "class A { void m() { for (int i = 0; i < 3; i++) {} } }",
      "parts",
      "class A { void m() { for (;;) {} } }",
    ],
    [
      "cpp",
      "void f() { for (int i = 0; i < 3; i++) {} }",
      "parts",
      "void f() { for (;;) {} }",
    ],
    ["javascript", "for (let i = 0; i < 3; i++) {}", "parts", "for (;;) {}"],
    [
      "java",
      "class A { void m() { f((a)); } }",
      "parts",
      "class A { void m() { f((___)); } }",
    ],
    [
      "java",
      "class A { void m() { x = new int[3][4]; } }",
      "dims",
      "class A { void m() { x = new int[___]; } }",
    ],
    [
      "java",
      "class A { void m() { x = new int[] {1}; } }",
      "dims",
      "class A { void m() { x = new int[] {1}; } }",
    ],
    [
      "java",
      "class A { void m() { f(v -> 1); } }",
      "params",
      "class A { void m() { f(() -> 1); } }",
    ],
    [
      "java",
      "class A { void m() { f((v) -> 1); } }",
      "params",
      "class A { void m() { f(() -> 1); } }",
    ],
    [
      "csharp",
      "class A { void m() { f(v => 1); } }",
      "params",
      "class A { void m() { f(() => 1); } }",
    ],
    [
      "csharp",
      "class A { void m() { f((a)); } }",
      "parts",
      "class A { void m() { f((___)); } }",
    ],
    [
      "csharp",
      "class A { void m() { x = new int[5]; } }",
      "type#2",
      "class A { void m() { x = new ___[5]; } }",
    ],
    [
      "csharp",
      "class A { void m() { x = new[] { 1 }; } }",
      "init",
      "class A { void m() { x = new[] { }; } }",
    ],
    [
      "csharp",
      "class A { void m() { x = new P { X = 1 }; } }",
      "init",
      "class A { void m() { x = new P { }; } }",
    ],
    [
      "csharp",
      "class A { void m() { x = new P() { X = 1 }; } }",
      "init",
      "class A { void m() { x = new P(); } }",
    ],
    ["csharp", "namespace N { class C {} }", "body", "namespace N { }"],
    [
      "cpp",
      "void f() { cout << a << b; }",
      "items",
      "void f() { cout << ___; }",
    ],
    ["cpp", "void f() { cin >> a >> b; }", "items", "void f() { cin >> ___; }"],
    ["cpp", "typedef int A;", "names", "typedef int ___;"],
    [
      "cpp",
      "class A { virtual int f() = 0; };",
      "ret",
      "class A { virtual ___ f() = 0; };",
    ],
    ["cpp", "int* f() {}", "ret", "___* f() {}"],
    [
      "cpp",
      "void f() { try { f(); } catch (int e) { g(); } }",
      "catches",
      "void f() { try { f(); } catch (...) { } }",
    ],
    ["cpp", "void f() { a[0] = (1); }", "index", "void f() { a[___] = (1); }"],
    ["cpp", "void f() { a[0] = (1); }", "parts", "void f() { a[0] = (___); }"],
    [
      "go",
      "package p\n\nfunc f() {\n\tif v, ok := g(); ok {}\n}\n",
      "init",
      "package p\n\nfunc f() {\n\tif ok {}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tswitch x := g(); x {}\n}\n",
      "init",
      "package p\n\nfunc f() {\n\tswitch x {}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tfor i := range v {}\n}\n",
      "names",
      "package p\n\nfunc f() {\n\tfor range v {}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tswitch s := x.(type) {}\n}\n",
      "name#3",
      "package p\n\nfunc f() {\n\tswitch x.(type) {}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tselect {\n\tcase j := <-c:\n\t}\n}\n",
      "names",
      "package p\n\nfunc f() {\n\tselect {\n\tcase <-c:\n\t}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tswitch x {\n\tcase 1, 2:\n\t}\n}\n",
      "values",
      "package p\n\nfunc f() {\n\tswitch x {\n\tcase ___:\n\t}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\touter:\n\tfor {\n\t}\n}\n",
      "label",
      "package p\n\nfunc f() {\n\tfor {\n\t}\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tgoto done\n}\n",
      "label",
      "package p\n\nfunc f() {\n\tgoto ___\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tx = append(x, y...)\n}\n",
      "args",
      "package p\n\nfunc f() {\n\tx = append()\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tx = y\n}\n",
      "targets",
      "package p\n\nfunc f() {\n\t___ = y\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tx = a[0]\n}\n",
      "index",
      "package p\n\nfunc f() {\n\tx = a[___]\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tvar x int = 1\n}\n",
      "names",
      "package p\n\nfunc f() {\n\tvar ___ int = 1\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tconst n = 1\n}\n",
      "names",
      "package p\n\nfunc f() {\n\tconst ___ = 1\n}\n",
    ],
    [
      "go",
      "package p\n\nfunc f() {\n\tg((1))\n}\n",
      "parts",
      "package p\n\nfunc f() {\n\tg((___))\n}\n",
    ],
    ["javascript", 'import a from "b";', "source", 'import a from "";'],
    [
      "javascript",
      'import * as a from "b";',
      "alias",
      'import * as ___ from "b";',
    ],
    ["javascript", "try {} catch (e) {}", "param", "try {} catch (___) {}"],
    ["javascript", "export default a;", "items", "export default ___;"],
    ["javascript", "export { a };", "items", "export { };"],
    ["javascript", "f(x => 1);", "params", "f(() => 1);"],
    ["javascript", "function f(a = 1, b) {}", "params", "function f() {}"],
    ["javascript", "let [a = 1, b] = c;", "items", "let [] = c;"],
    ["javascript", "let {a = 1} = c;", "default", "let {a} = c;"],
    ["javascript", "let {a: b} = c;", "value#2", "let {a} = c;"],
    ["lua", "t = {1; 2, 3}", "fields", "t = {}"],
    ["python", "def f():\n    return 1\n", "body#2", "def f():\n    ___\n"],
    [
      "python",
      "if a:\n    b\nelse:\n    c\nd\n",
      "body",
      "if a:\n    ___\nelse:\n    c\nd\n",
    ],
    ["python", "a = 1 if b else 2", "parts", "a = ___"],
    ["python", "a = [(x + 1) for x in b]", "parts", "a = [___]"],
    ["python", "a[1:2]", "index", "a[___]"],
    ["python", "def f():\n    yield 1\n", "value", "def f():\n    yield ___\n"],
    [
      "python",
      "try:\n    a\nexcept B:\n    c\nd\n",
      "rest",
      "try:\n    a\nexcept: ___\nd\n",
    ],
    [
      "python",
      "class A:\n    @b\n    def c():\n        d\n",
      "decorators",
      "class A:\n    def c():\n        d\n",
    ],
  ];
  /** does the parser read `text` with no error? */
  const parses = (lang: string, text: string): boolean => {
    const { parser, table } = LANGUAGES.find((l) => l.id === lang)!;
    let ok = true;
    (parser as Parameters<typeof lezerLanguage>[0]).parse(text).iterate({
      enter: (n) => void (ok &&= !n.type.isError && !table.damaged?.(n, text)),
    });
    return ok;
  };
  test.each(CASES)("%s: %s without its %s", (lang, program, which, want) => {
    expect(parses(lang, program)).toBe(true);
    const ed = make(lang, program);
    const [name, nth = "1"] = which.split("#");
    const slots = all(ed).flatMap((n) => n.slots);
    const slot = slots.filter((s) => s.name === name && s.nodes.length)[
      +nth - 1
    ];
    ed.removeNodes([...slot.nodes]);
    expect(textOf(ed)).toBe(want);
    expect(parses(lang, want)).toBe(true);
    expect(checkBlockEditor(ed)).toEqual([]);
    undo(ed.view);
    expect(textOf(ed)).toBe(program);
  });
});

test.each<[string, string[], string]>([
  ["(A, B -> C)", ["A"], "(B -> C)"],
  ["(A, B -> C)", ["B"], "(A -> C)"],
  ["(A, B -> C)", ["C"], "(A, B -> ___)"],
  ["(A, B -> C)", ["A", "B"], "(-> C)"],
  ["(A, B -> C)", ["A", "C"], "(B -> ___)"],
  ["(A, B -> C)", ["B", "C"], "(A, ___ -> ___)"],
  ["(A -> (B -> C))", ["(B -> C)"], "(A -> ___)"],
  // (a comment stays, and the comma before it with it)
  ["(A, #| c |# B -> C)", ["B"], "(A, #| c |# ___ -> C)"],
  ["(A -> #| c |# C)", ["C"], "(A -> #| c |# ___)"],
])("Pyret's %s without %j is %s", (type, what, want) => {
  const program = `x :: ${type}`;
  const ed = make("pyret", program);
  ed.removeNodes(
    what.map((w) =>
      all(ed).find((n) => program.slice(n.from, n.to) === w && !!n.parent)!
    )
  );
  expect(textOf(ed)).toBe(`x :: ${want}`);
  expect(ed.errorCount()).toBe(0);
  expect(checkBlockEditor(ed)).toEqual([]);
  undo(ed.view);
  expect(textOf(ed)).toBe(program);
});

test("nothing to remove is no change", () => {
  expect(changes("scheme", "(f 1)", [])).toEqual([]);
});
