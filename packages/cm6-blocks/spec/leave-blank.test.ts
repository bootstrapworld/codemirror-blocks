/*
 * A block that has to be there (a body, a name, the operator of `+=`) is deleted: what is left in its place is something that parses there
 * (`blank` of its row or of its slot), so the program still does.
 */
import { undo } from "@codemirror/commands";
import type { lezerLanguage } from "../src/language/lezer";
import { all, make, text as textOf } from "./helpers";
import { LANGUAGES } from "./languages";

/** language, program, the block that is deleted, what is left */
const CASES: [string, string, string, string][] = [
  [
    "python",
    "def f():\n    return 1\n\ng()\n",
    ":\n    return 1",
    "def f(): ___\n\ng()\n",
  ],
  [
    "python",
    "if a:\n    b\nelse:\n    c\n",
    ":\n    b",
    "if a: ___\nelse:\n    c\n",
  ],
  ["python", "class A:\n    pass\n", ":\n    pass", "class A: ___\n"],
  ["python", "a += 1\n", "+=", "a = 1\n"],
  ["python", "x = not a\n", "not", "x = a\n"],
  ["python", "x = -a\n", "-", "x = a\n"],
  [
    "python",
    "@d\ndef f():\n    pass\n",
    "def f():\n    pass",
    "@d\ndef ___(): ___\n",
  ],
  ["javascript", "function f() { g(); }\n", "{ g(); }", "function f() { }\n"],
  [
    "javascript",
    "if (a) { b(); } else { c(); }\n",
    "{ b(); }",
    "if (a) { } else { c(); }\n",
  ],
  ["javascript", "class A { f() {} }\n", "{ f() {} }", "class A { }\n"],
  [
    "javascript",
    "switch (a) { case 1: b(); }\n",
    "{ case 1: b(); }",
    "switch (a) { }\n",
  ],
  ["javascript", "a += 1;\n", "+=", "a = 1;\n"],
  ["javascript", "b = !a;\n", "!", "b = a;\n"],
  [
    "javascript",
    "function f() { return!a; }\n",
    "!",
    "function f() { return a; }\n",
  ],
  [
    "java",
    "class A { void f() { g(); } }\n",
    "{ g(); }",
    "class A { void f() { } }\n",
  ],
  [
    "java",
    "class A { void f() { if (a) continue; g(); } }\n",
    "continue;",
    "class A { void f() { if (a) { } g(); } }\n",
  ],
  ["java", "enum E { A, B }\n", "{ A, B }", "enum E { }\n"],
  [
    "java",
    "class A { void f() { switch (a) { default -> g(); } } }\n",
    "default",
    "class A { void f() { switch (a) { case ___ -> g(); } } }\n",
  ],
  [
    "csharp",
    "class A { void F() { while (a) b(); } }\n",
    "b();",
    "class A { void F() { while (a) { } } }\n",
  ],
  [
    "csharp",
    "class A { int F() => 1; }\n",
    "=> 1",
    "class A { int F() => ___; }\n",
  ],
  [
    "csharp",
    "class A { int P { get; } }\n",
    "get",
    "class A { int P { get; } }\n",
  ],
  [
    "cpp",
    "int main() { for (auto& n : a) { b(); } }\n",
    "& n",
    "int main() { for (auto ___ : a) { b(); } }\n",
  ],
  [
    "cpp",
    "int main() { auto f = [](int n) { return n; }; }\n",
    "[]",
    "int main() { auto f = [](int n) { return n; }; }\n",
  ],
  [
    "cpp",
    "int main() { do { a(); } while (b); }\n",
    "{ a(); }",
    "int main() { do { } while (b); }\n",
  ],
  [
    "cpp",
    "struct A { int a; A(int n) : a(n) {} };\n",
    "(n)",
    "struct A { int a; A(int n) : a() {} };\n",
  ],
  ["go", 'package a\n\nimport "fmt"\n', '"fmt"', 'package a\n\nimport ""\n'],
  [
    "go",
    "package a\n\nfunc (p P) f() { g() }\n",
    "(p P)",
    "package a\n\nfunc (___) f() { g() }\n",
  ],
  [
    "go",
    "package a\n\nfunc f() { for a { g() } }\n",
    "{ g() }",
    "package a\n\nfunc f() { for a { } }\n",
  ],
  [
    "go",
    "package a\n\nfunc f() { x += 1 }\n",
    "+=",
    "package a\n\nfunc f() { x = 1 }\n",
  ],
  [
    "go",
    "package a\n\nvar x = []int{1, 2}\n",
    "{1, 2}",
    "package a\n\nvar x = []int{ }\n",
  ],
  ["rust", "fn f() { g(); }\n", "{ g(); }", "fn f() { }\n"],
  [
    "rust",
    "#[a]\nstruct P { x: i32 }\n",
    "struct P { x: i32 }",
    "#[a]\nstruct ___;\n",
  ],
  ["rust", 'fn f() { println!("a"); }\n', '("a")', "fn f() { println!(); }\n"],
  ["rust", "enum E { A, B }\n", "{ A, B }", "enum E { }\n"],
  ["lua", "while a do b() end\n", "do b() end", "while a do end\n"],
  [
    "lua",
    "if a then b() else c() end\n",
    "then b()",
    "if a then else c() end\n",
  ],
  ["lua", "local x = not a\n", "not", "local x = a\n"],
  ["lua", "x += 1\n", "+=", "x = 1\n"],
  ["pyret", "fun f(a): 1 end\n", "f", "fun ___(a): 1 end\n"],
  ["pyret", "x = 1\n", "x", "___ = 1\n"],
  ["pyret", "a.b\n", "b", "a.___\n"],
  ["pyret", "import lists as L\n", "lists", "import ___ as L\n"],
  [
    "pyret",
    'fun f(a):\n  doc: "b"\n  1\nend\n',
    '"b"',
    'fun f(a):\n  doc: ""\n  1\nend\n',
  ],
  [
    "sql",
    "SELECT a FROM b WHERE a BETWEEN 1 AND 2;\n",
    "BETWEEN",
    "SELECT a FROM b WHERE a BETWEEN 1 AND 2;\n",
  ],
  [
    "sql",
    "SELECT a FROM b WHERE EXISTS (SELECT c FROM d);\n",
    "(SELECT c FROM d)",
    "SELECT a FROM b WHERE EXISTS (SELECT ___);\n",
  ],
];

const parses = (id: string, t: string): boolean => {
  const L = LANGUAGES.find((l) => l.id === id)!;
  let ok = true;
  const parser = L.parser as Parameters<typeof lezerLanguage>[0];
  parser.parse(t).iterate({
    enter: (n) => void (ok &&= !n.type.isError && !L.table.damaged?.(n, t)),
  });
  return ok;
};

test.each(CASES)("%s: %j minus %j", (lang, program, gone, want) => {
  expect(parses(lang, program)).toBe(true);
  const ed = make(lang, program);
  const node = all(ed).find(
    (n) =>
      ed.slotOfNode(n)?.kind === "one" &&
      program.slice(n.from, n.to).trimEnd() === gone
  )!;
  expect(node).toBeDefined();
  ed.removeNode(node);
  expect(textOf(ed)).toBe(want);
  expect(parses(lang, want)).toBe(true);
  if (want !== program) undo(ed.view);
  expect(textOf(ed)).toBe(program);
});

test("the name that is left where a Pyret name was is a hole, to be filled", () => {
  const ed = make("pyret", "fun f(a): 1 end\n");
  ed.removeNode(all(ed).find((n) => n.value === "f")!);
  const hole = all(ed).find((n) => n.value === "___")!;
  expect(ed.isBlank(hole)).toBe(true);
});

test("a body moved out of its place leaves an empty one", () => {
  const ed = make("javascript", "if (a) { b(); }\nc();\n");
  const body = all(ed).find((n) => ed.slotOfNode(n)?.name === "then")!;
  ed.moveNodes([body], { slot: ed.slotOfNode(ed.roots()[0])!, index: 2 });
  expect(textOf(ed)).toBe("if (a) { }\nc();\n{ b(); }\n");
});
