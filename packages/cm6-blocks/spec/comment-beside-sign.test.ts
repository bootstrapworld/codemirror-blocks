/** @jest-environment jsdom */
/*
 * A comment beside the sign of a place that holds exactly one block (`x = /* c *\/ 1`, `if /* c *\/ (x)`) is in no list. It is shown on the block
 * next to it. (It was shown nowhere, unless all the places of the block around it were of that kind and it was right after a block.)
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { BNode } from "../src/model/types";
import { all, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

type Editor = ReturnType<typeof make>;

/** language, program, the block its comment `c` is shown on */
const CASES: [string, string, string][] = [
  ["javascript", "x = /* c */ 1;", "1"],
  ["javascript", "x /* c */ = 1;", "x"],
  ["javascript", "a ? /* c */ b : d;", "b"],
  ["javascript", "a ? b : /* c */ d;", "d"],
  ["javascript", "let /* c */ x = 1, y = 2;", "x"],
  ["javascript", "if /* c */ (x) { f(); } else { g(); }", "x"],
  ["javascript", "g /* c */ ();", "g"],
  ["javascript", "a[ /* c */ i];", "i"],
  ["scheme", "(define #| c |# x 5)", "x"],
  // (after a block on its line: that block, as everywhere)
  ["scheme", "(define x #| c |# 5)", "x"],
  ["wescheme", "(if #| c |# a b d)", "a"],
  ["java", "class A { int x /* c */ = 1; }", "x"],
  ["csharp", "class A { int F(int /* c */a) { } }", "int"],
  ["cpp", "int f() { while (/* c */ a) { } }", "a"],
  ["go", "type /* c */ T = map[string]int", "T"],
  ["rust", "fn/* c */ k() {}", "k"],
  ["lua", "for i --[[ c ]] = 1, 3 do end", "i"],
  ["sql", "DELETE /* c */ FROM t;", "t"],
  // (a part that does not parse alone)
  ["pyret", "fun f(r #| c |# :: Number): r end", "r"],
];

const squeeze = (s: string): string => s.replace(/\s+/g, "");
const SIGNS = /\/\* c \*\/|#\| c \|#|--\[\[ c \]\]/;
const parses = (lang: string, source: string): boolean => {
  let ok = true;
  const { parser } = LANGUAGES.find((l) => l.id === lang)!;
  (parser as import("@lezer/common").Parser).parse(source).iterate({
    enter: (n) => {
      if (n.type.isError) ok = false;
    },
  });
  return ok;
};

describe.each(CASES)("%s: %s", (lang, source, block) => {
  const holder = (ed: Editor): BNode =>
    all(ed).find((n) => SIGNS.test(ed.commentOf(n)?.value ?? ""))!;
  /** `edit` on a new editor leaves a program that parses, and undo brings the old one back; returns what it leaves */
  const after = (edit: (ed: Editor) => void): string => {
    const ed = make(lang, source);
    edit(ed);
    const left = text(ed);
    expect(parses(lang, left)).toBe(true);
    expect(checkBlockEditor(ed)).toEqual([]);
    undo(ed.view);
    expect(text(ed)).toBe(source);
    expect(checkBlockEditor(ed)).toEqual([]);
    return left;
  };

  test("the comment is shown on the block next to it", () => {
    const ed = make(lang, source);
    const n = holder(ed);
    expect(source.slice(n.from, n.to)).toBe(block);
    expect(ed.renderer.element(n).getAttribute("data-comment")).toBe("c");
    expect(checkBlockEditor(ed)).toEqual([]);
  });
  test("its words are edited in place, and stay a comment of the same kind", () =>
    expect(after((ed) => ed.setComment(holder(ed), "zz"))).toBe(
      source.replace(/ c /, " zz ")
    ));
  test("it is removed, and keeps no two words together", () =>
    expect(squeeze(after((ed) => ed.setComment(holder(ed), "")))).toBe(
      squeeze(source.replace(SIGNS, ""))
    ));
  test("the block is replaced: the comment stays", () =>
    expect(squeeze(after((ed) => ed.replaceWithTexts(holder(ed), ["w"])))).toBe(
      squeeze(
        ((n) => source.slice(0, n.from) + "w" + source.slice(n.to))(
          holder(make(lang, source))
        )
      )
    ));
  test("the block is cut with its comment", () => {
    const left = after((ed) => ed.removeNodes([holder(ed)], true));
    expect(left).not.toMatch(SIGNS);
  });
});

test("words may not close the comment early", () => {
  const ed = make("lua", "for i --[[ c ]] = 1, 3 do end");
  ed.setComment(
    all(ed).find((n) => ed.commentOf(n))!,
    "a ]] b"
  );
  expect(text(ed)).toBe("for i --[=[ a ]] b ]=] = 1, 3 do end");
});

describe("a comment that touches the word before it is a block of the list, though Lezer puts it inside the word", () => {
  test.each([
    ["javascript", "f(x/* c */, 3);", "args"],
    ["javascript", "[x/* c */, 3];", "elements"],
    ["java", "class A { int b = g(a/* c */, 1); }", "args"],
    ["rust", "fn f() { g(a/* c */, 1); }", "args"],
  ])("%s: %s", (lang, source, name) => {
    const ed = make(lang, source);
    const list = all(ed)
      .flatMap((n) => n.slots)
      .find((s) => s.name === name && s.nodes.length === 3)!;
    expect(list.nodes.map((n) => n.kind === "comment")).toEqual([
      false,
      true,
      false,
    ]);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.removeNodes([list.nodes[0]]);
    expect(parses(lang, text(ed))).toBe(true);
    expect(text(ed)).toContain("/* c */");
    undo(ed.view);
    expect(text(ed)).toBe(source);
  });
});

describe("HTML: a block that moves with the comment that touches it (soak seed 484891)", () => {
  test("no space comes between them", () => {
    const ed = make("html", "><!-- c -->x\n<b></b>\n");
    const [block] = ed.roots();
    ed.moveNodes([block], { slot: ed.doc.program.slots[0], index: 3 });
    expect(text(ed)).toContain("><!-- c -->");
    expect(squeeze(text(ed))).toBe("x><!--c--><b></b>");
    expect(checkBlockEditor(ed)).toEqual([]);
    undo(ed.view);
    expect(text(ed)).toBe("><!-- c -->x\n<b></b>\n");
  });
});
