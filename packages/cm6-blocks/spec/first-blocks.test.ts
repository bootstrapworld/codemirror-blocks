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
  // (Python: a clause on lines of its own, as far in as the `if`)
  ["python", "if a:\n    b\n", "rest", "c()", "if a:\n    b\nelse:\n    c()\n"],
  ["python", "if a: b\n", "rest", "c()", "if a: b\nelse:\n    c()\n"],
  [
    "python",
    "if a:\n    b\n",
    "rest",
    "elif c:\n    d",
    "if a:\n    b\nelif c:\n    d\n",
  ],
  [
    "python",
    "def f():\n  if a:\n    b # one\n\n  c\n",
    "rest",
    "d",
    "def f():\n  if a:\n    b # one\n  else:\n    d\n\n  c\n",
  ],
  [
    "python",
    "if a:\n    b\n",
    "rest",
    "while c:\n    d",
    "if a:\n    b\nelse:\n    while c:\n        d\n",
  ],
  [
    "pyret",
    "fun f(a): a end",
    "where",
    "f(1) is 1",
    "fun f(a): a where: f(1) is 1 end",
  ],
  [
    "pyret",
    "fun f(a):\n  a\nend",
    "where",
    "f(1) is 1",
    "fun f(a):\n  a\nwhere:\n  f(1) is 1\nend",
  ],
  [
    "pyret",
    "data D:\n  | v\nend",
    "where",
    "v is v",
    "data D:\n  | v\nwhere:\n  v is v\nend",
  ],
  [
    "pyret",
    "data D:\n  | v\nwhere:\n  v is v\nend",
    "sharing",
    "method m(self): 0 end",
    "data D:\n  | v\nsharing:\n  method m(self): 0 end\nwhere:\n  v is v\nend",
  ],
  [
    "pyret",
    "data D: | v end",
    "sharing",
    "x: 1",
    "data D: | v sharing: x: 1 end",
  ],
  ["pyret", "fun f(a): a end", "doc", '"d"', 'fun f(a): doc: "d" a end'],
  [
    "pyret",
    "fun f(a):\n  a\nend",
    "doc",
    '"d"',
    'fun f(a):\n  doc: "d"\n  a\nend',
  ],
  [
    "java",
    "class A<S> { void m(int a) {} }",
    "generics",
    "T",
    "class A<S> { <T> void m(int a) {} }",
  ],
  [
    "java",
    "class A<S> { public static void m(int a) {} }",
    "generics",
    "T",
    "class A<S> { public static <T> void m(int a) {} }",
  ],
  [
    "java",
    "class A<S> { public A(int a) {} }",
    "generics",
    "<T>",
    "class A<S> { public <T> A(int a) {} }",
  ],
  [
    "csharp",
    "class A { string S { get; } }",
    "value",
    '"a"',
    'class A { string S { get; } = "a"; }',
  ],
  [
    "rust",
    "fn f() { for a in b {} }",
    "label",
    "'x",
    "fn f() { 'x: for a in b {} }",
  ],
  [
    "rust",
    "fn f() { loop { break } }",
    "label",
    "x",
    "fn f() { 'x: loop { break } }",
  ],
  [
    "rust",
    "fn f() { 'x: loop { break } }",
    "label",
    "'x",
    "fn f() { 'x: loop { break 'x } }",
  ],
  [
    "rust",
    "fn f() { 'x: loop { continue; } }",
    "label",
    "'x",
    "fn f() { 'x: loop { continue 'x; } }",
  ],
  ["rust", "fn f() { while a {} }", "label", "'x", "fn f() { 'x: while a {} }"],
  ["rust", "fn f() { loop {} }", "label", "'x:", "fn f() { 'x: loop {} }"],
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

test("Python's `else` after a last line with no line break", () => {
  const ed = make("python", "if a: b");
  ed.insertText(slotOf(ed, "rest"), 0, "c()");
  expect(text(ed)).toBe("if a: b\nelse:\n    c()");
  undo(ed.view);
  expect(text(ed)).toBe("if a: b");
});

test("the lines of a string are not indented with the block they are in", () => {
  const ed = make("python", "if a:\n    b\n");
  ed.insertText(slotOf(ed, "rest"), 0, 'f("""x\ny""",\n  c)');
  expect(text(ed)).toBe('if a:\n    b\nelse:\n    f("""x\ny""",\n      c)\n');
});

test.each([
  ["python", "if a:\n    b\nwhile c:\n    d\n", "while c:\n    d", "rest"],
  ["javascript", "if (a) { b(); }\ne", "e", "else"],
])(
  "%s: a block that is moved there has the focus",
  (lang, program, src, name) => {
    const ed = make(lang, program);
    const n = all(ed).find((x) => program.slice(x.from, x.to).trim() === src)!;
    ed.focusDrawn(n);
    ed.moveNodes([n], { slot: slotOf(ed, name), index: 0 });
    const now = ed.focusedNode()!;
    const line = text(ed).slice(now.from, now.to).trim().split("\n")[0];
    expect(line.replace(/;$/, "")).toBe(src.split("\n")[0]);
    expect(checkBlockEditor(ed)).toEqual([]);
  }
);

test("taken out again, the program is what it was", () => {
  for (const [lang, program, name, snippet] of CASES) {
    // (brackets stay, as those of `class A():` and `when ()` do, and a block in the braces of an `else` is not the `else`)
    if (/^(generics|bases|filter|else)$/.test(name)) continue;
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
    // (the line of a clause that was on lines of its own stays, blank)
    const noBlankLines = (t: string): string => t.replace(/\n\s*\n/g, "\n");
    expect([lang, name, noBlankLines(text(ed))]).toEqual([
      lang,
      name,
      noBlankLines(program),
    ]);
  }
});

test.each([
  // a closure with a type has to have braces; only a constructor has initializers; a join has ON or USING; an `else` has no
  // condition; a property with an arrow has its value there
  ["rust", "fn f() -> i32 { g(|n| n) }", "ret"],
  ["cpp", "int f() {}", "inits"],
  ["sql", "SELECT a FROM t JOIN u ON a = b;", "using"],
  ["python", "if a: b\nelse: c\n", "head"],
  ["csharp", "class A { string S => a; }", "value"],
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
