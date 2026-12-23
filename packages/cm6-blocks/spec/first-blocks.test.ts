/** @jest-environment jsdom */
/*
 * The first block of a list with no brackets of its own (`else`, `-> int`, `extends B`, `<T>`): it is written right after the part of the block
 * before the list, with the sign or the word the list needs (`first` and `before` of a slot; first-block.ts).
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import { afterElse, afterSign, afterWord, between } from "../src";
import { all, make, text } from "./helpers";

type Editor = ReturnType<typeof make>;
const slotOf = (ed: Editor, name: string) =>
  all(ed)
    .flatMap((n) => n.slots)
    .find((s) => s.name === name && !s.nodes.length)!;

/** language, program, list, what is put in, and the program then */
const CASES: [string, string, string, string, string][] = [
  [
    "javascript",
    "if (a) { b(); }",
    "else",
    "c()",
    "if (a) { b(); } else { c(); }",
  ],
  [
    "javascript",
    "if (a) b();",
    "else",
    "{ c(); }",
    "if (a) b(); else { c(); }",
  ],
  [
    "javascript",
    "if (a) { b(); }",
    "else",
    "if (c) { d(); }",
    "if (a) { b(); } else if (c) { d(); }",
  ],
  ["javascript", "class A {}", "base", "B", "class A extends B {}"],
  ["javascript", "let x = 1;", "rest", "y = 2", "let x = 1, y = 2;"],
  ["python", "class A:\n    pass\n", "bases", "B", "class A(B):\n    pass\n"],
  [
    "python",
    "def f(a=1): pass\n",
    "annotation",
    "int",
    "def f(a: int=1): pass\n",
  ],
  ["python", "import os\n", "alias", "o", "import os as o\n"],
  ["rust", "fn f() {}", "ret", "i32", "fn f() -> i32 {}"],
  ["rust", "fn f(a: u8) {}", "ret", "i32", "fn f(a: u8) -> i32 {}"],
  ["rust", "fn f(a: u8) {}", "generics", "T", "fn f<T>(a: u8) {}"],
  [
    "rust",
    "fn f(a: u8) -> i32 {}",
    "where",
    "T: Clone",
    "fn f(a: u8) -> i32 where T: Clone {}",
  ],
  [
    "rust",
    "fn f() { let a = 1; }",
    "type",
    "i32",
    "fn f() { let a: i32 = 1; }",
  ],
  [
    "rust",
    "fn f() { if a { b(); } }",
    "else",
    "c()",
    "fn f() { if a { b(); } else { c() } }",
  ],
  [
    "rust",
    "fn f() { match a { 1 => 2 } }",
    "guard",
    "b",
    "fn f() { match a { 1 if b => 2 } }",
  ],
  ["rust", "fn f() { return }", "value", "1", "fn f() { return 1 }"],
  ["rust", "struct P { x: i32 }", "generics", "T", "struct P<T> { x: i32 }"],
  [
    "go",
    "package p\nfunc f() {}\n",
    "ret",
    "int",
    "package p\nfunc f() int {}\n",
  ],
  [
    "go",
    "package p\nfunc f(a int) {}\n",
    "ret",
    "int",
    "package p\nfunc f(a int) int {}\n",
  ],
  [
    "go",
    "package p\nfunc f() { return }\n",
    "value",
    "1",
    "package p\nfunc f() { return 1 }\n",
  ],
  [
    "go",
    "package p\nfunc f() { if a { b() } }\n",
    "else",
    "c()",
    "package p\nfunc f() { if a { b() } else { c() } }\n",
  ],
  [
    "go",
    "package p\nfunc f(a int) {}\n",
    "generics",
    "T",
    "package p\nfunc f[T any](a int) {}\n",
  ],
  ["go", "package p\nvar a int\n", "value", "1", "package p\nvar a int = 1\n"],
  ["java", "class A {}", "superclass", "B", "class A extends B {}"],
  [
    "java",
    "class A extends B {}",
    "interfaces",
    "C",
    "class A extends B implements C {}",
  ],
  ["java", "class A {}", "generics", "T", "class A<T> {}"],
  [
    "java",
    "class A { void m(int a) {} }",
    "throws",
    "E",
    "class A { void m(int a) throws E {} }",
  ],
  [
    "java",
    "class A { void m() { if (a) { b(); } } }",
    "else",
    "c()",
    "class A { void m() { if (a) { b(); } else { c(); } } }",
  ],
  ["csharp", "class A {}", "bases", "B", "class A : B {}"],
  [
    "csharp",
    "class A { void M() {} }",
    "generics",
    "T",
    "class A<T> { void M() {} }",
  ],
  [
    "csharp",
    "class A { void M() { if (a) { B(); } } }",
    "else",
    "C()",
    "class A { void M() { if (a) { B(); } else { C(); } } }",
  ],
  [
    "csharp",
    "class A { void M() { try { B(); } catch (E e) { C(); } } }",
    "filter",
    "(d)",
    "class A { void M() { try { B(); } catch (E e) when (d) { C(); } } }",
  ],
  ["cpp", "class A {};", "base", "public B", "class A : public B {};"],
  [
    "cpp",
    "void f() { if (a) { b(); } }",
    "else",
    "c()",
    "void f() { if (a) { b(); } else { c(); } }",
  ],
  [
    "cpp",
    "enum class E { A };",
    "type",
    "short",
    "enum class E : short { A };",
  ],
  ["cpp", "enum E { A, B };", "value", "1", "enum E { A = 1, B };"],
  [
    "cpp",
    "int f() { return [](int n) { return n; }(1); }",
    "ret",
    "int",
    "int f() { return [](int n) -> int { return n; }(1); }",
  ],
  [
    "pyret",
    "fun f(a): a end",
    "returns",
    "Number",
    "fun f(a) -> Number: a end",
  ],
  ["pyret", "fun f(): 1 end", "returns", "Number", "fun f() -> Number: 1 end"],
  ["pyret", "fun f(a): a end", "ann", "Number", "fun f(a :: Number): a end"],
  [
    "pyret",
    "if a: b else if c: d end",
    "else",
    "e",
    "if a: b else if c: d else: e end",
  ],
  ["lua", "function f(a) end", "generics", "T", "function f<T>(a) end"],
  [
    "sql",
    "SELECT a FROM t LIMIT 4;",
    "offset",
    "2",
    "SELECT a FROM t LIMIT 4 OFFSET 2;",
  ],
];

test.each(CASES)("%s: %s, its %s: %s", (lang, program, name, snippet, want) => {
  const ed = make(lang, program);
  const slot = slotOf(ed, name);
  expect(ed.hasPlace(slot)).toBe(true);
  expect(ed.refuseInsert(slot, 0, snippet)).toBeNull();
  ed.insertText(slot, 0, snippet);
  expect(text(ed)).toBe(want);
  expect(all(ed).some((n) => n.kind === "error")).toBe(false);
  expect(checkBlockEditor(ed)).toEqual([]);
  undo(ed.view);
  expect(text(ed)).toBe(program);
});

test("taken out again, the program is what it was", () => {
  for (const [lang, program, name, snippet] of CASES) {
    // (brackets stay, as those of `class A():` and `when ()` do; a block in the braces of an `else` is not the `else`; and in JavaScript's
    // `let x = 1, y = 2` the `=` is between two blocks of the list, no block's sign)
    if (/^(generics|bases|filter|else|rest)$/.test(name)) continue;
    const ed = make(lang, program);
    ed.insertText(slotOf(ed, name), 0, snippet);
    const at = text(ed).lastIndexOf(snippet);
    const has = (n: { from: number; to: number }): boolean =>
      n.from < at + snippet.length && n.to > at;
    const slot = all(ed)
      .flatMap((n) => n.slots)
      .find((s) => s.name === name && s.nodes.some(has))!;
    expect([lang, name, !!slot]).toEqual([lang, name, true]);
    ed.removeNodes(slot.nodes);
    expect([lang, name, text(ed)]).toEqual([lang, name, program]);
  }
});

test.each([
  // a closure with a type has to have braces; only a constructor has initializers; a join has ON or USING; `if` with no `else` in Python
  ["rust", "fn f() -> i32 { g(|n| n) }", "ret"],
  ["cpp", "int f() {}", "inits"],
  ["sql", "SELECT a FROM t JOIN u ON a = b;", "using"],
  ["python", "if a:\n    b\n", "rest"],
])("%s: %s has no place for its %s", (lang, program, name) => {
  const ed = make(lang, program);
  expect(ed.hasPlace(slotOf(ed, name))).toBe(false);
  expect(() => ed.insertText(slotOf(ed, name), 0, "zq")).toThrow(
    /no place for a block/
  );
  expect(text(ed)).toBe(program);
});

test("what is written already with its sign, word or braces is not given another", () => {
  expect(between("<", ">")("<T>")).toBe("<T>");
  expect(afterWord("where")("where T: A")).toBe(" where T: A");
  expect(afterWord("where")("whereabouts")).toBe(" where whereabouts");
  expect(afterSign(":")(": B")).toBe(" : B");
  expect(afterElse(";")("c();")).toBe(" else { c(); }");
  expect(afterElse()("iffy")).toBe(" else { iffy }");
});
