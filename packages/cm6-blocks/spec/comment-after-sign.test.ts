/** @jest-environment jsdom */
/*
 * A comment right after the sign or word a list is written with, before its first block (`int x = /* c *\/ 1;`): it is a block of that list.
 * (It was in no list, so it was not drawn, or in the list before the sign.)
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { BNode, Slot } from "../src/model/types";
import { all, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

type Editor = ReturnType<typeof make>;

/** language, program (`@` is where the comment goes), the comment, the list, and the program with the list's block removed */
const CASES: [string, string, string, string, string][] = [
  [
    "java",
    "class A { int x = @1; }",
    "/* c */",
    "value",
    "class A { int x @; }",
  ],
  [
    "java",
    "class A { int x = @1; }",
    "// c\n",
    "value",
    "class A { int x @; }",
  ],
  [
    "java",
    "class A { void m() { if (a) b(); else @d(); } }",
    "/* c */",
    "else",
    "class A { void m() { if (a) b(); @} }",
  ],
  [
    "javascript",
    "if (a) { b(); } else @{ d(); }",
    "/* c */",
    "else",
    "if (a) { b(); } @",
  ],
  ["javascript", "let a = 1, @b = 2;", "// c\n", "rest", "let a = 1 @;"],
  ["cpp", "int x = @1;", "/* c */", "value", "int x @;"],
  [
    "csharp",
    "class A { int P { get; } = @1; }",
    "/* c */",
    "value",
    "class A { int P { get; } @ }",
  ],
  [
    "go",
    "func f() { x, y := @a }",
    "/* c */",
    "value",
    "func f() { x, y := @___ }",
  ],
  ["lua", "local x = @1", "--[[ c ]]", "value", "local x @"],
  ["rust", "fn f(a: u8) -> @u16 { 1 }", "/* c */", "ret", "fn f(a: u8) @{ 1 }"],
  ["rust", "fn f(a: @u8) {}", "/* c */", "type", "fn f(a: @___) {}"],
  [
    "pyret",
    "fun f(n :: @Number): n end",
    "#| c |#",
    "ann",
    "fun f(n @): n end",
  ],
  // (the word in the other case than the table's)
  [
    "sql",
    "select a from t join u on @b where c;",
    "/* c */",
    "on",
    "select a from t join u @ where c;",
  ],
];

const squeeze = (s: string): string => s.replace(/\s+/g, "");
const listOf = (ed: Editor, name: string): Slot =>
  all(ed)
    .flatMap((n) => n.slots)
    .find((s) => s.name === name && s.nodes.length > 0)!;
const itemOf = (slot: Slot): BNode =>
  slot.nodes.find((n) => n.kind !== "comment")!;
const errors = (lang: string, source: string): number => {
  let count = 0;
  const { parser } = LANGUAGES.find((l) => l.id === lang)!;
  (parser as import("@lezer/common").Parser).parse(source).iterate({
    enter: (n) => {
      if (n.type.isError) count++;
    },
  });
  return count;
};

describe.each(CASES)(
  "%s: %s with %j after the sign",
  (lang, program, comment, name, removed) => {
    const source = program.replace("@", comment + " ");
    const without = (s: string): string => squeeze(s.replace("@", ""));
    const withIt = (s: string): string => squeeze(s.replace("@", comment));
    /** `edit` on a new editor leaves `after`, blanks aside, and undo brings the program back */
    const check = (edit: (ed: Editor, slot: Slot) => void, after: string) => {
      const ed = make(lang, source);
      edit(ed, listOf(ed, name));
      expect(squeeze(text(ed))).toBe(after);
      expect(errors(lang, text(ed))).toBe(0);
      expect(checkBlockEditor(ed)).toEqual([]);
      undo(ed.view);
      expect(text(ed)).toBe(source);
      expect(checkBlockEditor(ed)).toEqual([]);
      expect(listOf(ed, name).nodes[0].kind).toBe("comment");
    };

    test("it is the first block of the list, and is drawn", () => {
      const ed = make(lang, source);
      const { nodes } = listOf(ed, name);
      expect(nodes.map((n) => n.kind === "comment")).toEqual([true, false]);
      expect(source.slice(nodes[0].from, nodes[0].to)).toBe(comment.trim());
      expect(ed.renderer.element(nodes[0]).isConnected).toBe(true);
      expect(checkBlockEditor(ed)).toEqual([]);
    });
    test("the block after it is removed: the sign goes, the comment stays", () =>
      check((ed, slot) => ed.removeNodes([itemOf(slot)]), withIt(removed)));
    test("the comment is removed", () =>
      check((ed, slot) => ed.removeNodes([slot.nodes[0]]), without(program)));
    test("both are removed", () =>
      check((ed, slot) => ed.removeNodes([...slot.nodes]), without(removed)));
    test("the block after it is replaced", () => {
      const item = itemOf(listOf(make(lang, source), name));
      const old = source.slice(item.from, item.to);
      const other = old.replace(/\w+/, "zz");
      check(
        (ed, slot) => ed.replaceText(itemOf(slot), other),
        squeeze(source.slice(0, item.from) + other + source.slice(item.to))
      );
    });
    test("the comment is moved out, to the end of the program", () =>
      check(
        (ed, slot) => ed.moveNodes([slot.nodes[0]], { at: text(ed).length }),
        without(program) + squeeze(comment)
      ));
  }
);

test.each([
  ["java", "class A { int x = @1; }", "/* c */", "value"],
  ["rust", "fn f() -> @u8 {}", "/* c */", "ret"],
  ["rust", "fn f(a: @u8) {}", "/* c */", "type"],
  ["csharp", "class A { int P { get; } = @1; }", "/* c */", "value"],
  ["pyret", "fun f(n :: @Number): n end", "#| c |#", "ann"],
])(
  "%s: %s, the block moved before the comment: the sign stays",
  (lang, program, comment, name) => {
    const source = program.replace("@", comment + " ");
    const ed = make(lang, source);
    const slot = listOf(ed, name);
    ed.moveNodes([itemOf(slot)], { slot, index: 0 });
    expect(squeeze(text(ed))).toBe(
      squeeze(program.replace(/@(\w+)/, `$1${comment}`))
    );
    expect(errors(lang, text(ed))).toBe(0);
    expect(checkBlockEditor(ed)).toEqual([]);
    undo(ed.view);
    expect(text(ed)).toBe(source);
  }
);

test("two comments after the sign are blocks of the list, in their order", () => {
  const ed = make("rust", "fn f(a: u8) -> /* 1 */ /* 2 */ u16 {}");
  const { nodes } = listOf(ed, "ret");
  expect(nodes.map((n) => n.value)).toEqual(["/* 1 */", "/* 2 */", "u16"]);
  ed.removeNodes([nodes[2]]);
  expect(text(ed)).toBe("fn f(a: u8) /* 1 */ /* 2 */ {}");
});

test("a line comment before the sign keeps its line when the sign goes", () => {
  const source = "int x // 1\n = /* 2 */ 1;";
  const ed = make("cpp", source);
  ed.removeNodes([itemOf(listOf(ed, "value"))]);
  expect(text(ed)).toBe("int x // 1\n  /* 2 */;");
  expect(errors("cpp", text(ed))).toBe(0);
});
