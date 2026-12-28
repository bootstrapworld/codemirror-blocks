/** @jest-environment jsdom */
// A comment that is edited keeps the signs it has, and new words cannot close it early.
import { checkBlockEditor } from "../src/editor/check";
import { balanceOf } from "../src/input/structured-typing";
import { commentParts, withWords, wordsOf } from "../src/language/comment-text";
import { blockSigns, isLineComment } from "../src/language/writing";
import { spanishEditor } from "../src";
import { luaTable } from "@bootstrapworld/cmb6-lua";
import { all, key, make, text } from "./helpers";

/** `source` with the first comment that goes with a block changed to `words` */
function edited(lang: string, source: string, words: string): string {
  const ed = make(lang, source);
  ed.setComment(
    all(ed).find((n) => ed.commentOf(n))!,
    words
  );
  expect(all(ed).filter((n) => n.kind === "error")).toEqual([]);
  expect(checkBlockEditor(ed)).toEqual([]);
  return text(ed);
}

test.each([
  // (what follows on the line stays in the program)
  ["lua", "f(1) --[==[ one ]==] g(2)", "two", "f(1) --[==[ two ]==] g(2)"],
  ["lua", "--[=[ one ]=]\nf(1)", "two", "--[=[ two ]=]\nf(1)"],
  ["lua", "f(1 --[[ one ]], 2)", "two", "f(1 --[[ two ]], 2)"],
  ["lua", "f(1 --[=[ one ]=], 2)", "two", "f(1 --[=[ two ]=], 2)"],
  ["lua", "f(1) -- one", "two", "f(1) -- two"],
  // (a higher level where the words would close it)
  ["lua", "f(1 --[[ a ]], 2)", "b[c[1]]", "f(1 --[=[ b[c[1]] ]=], 2)"],
  ["lua", "f(1 --[[ a ]], 2)", "]] ]=]", "f(1 --[==[ ]] ]=] ]==], 2)"],
  ["lua", "f(1 --[=[ a ]=], 2)", "b ]=] c", "f(1 --[==[ b ]=] c ]==], 2)"],
  ["lua", "f(1 --[=[ a ]=], 2)", "b ]] c", "f(1 --[=[ b ]] c ]=], 2)"],
  ["pyret", "f(1 #| one |#, 2)", "two", "f(1 #| two |#, 2)"],
  ["pyret", "f(1 #| one |#, 2)", "a |# b", "f(1 #| a  b |#, 2)"],
  // (block comments nest: an opening sign needs its closing one)
  ["pyret", "f(1 #| one |#, 2)", "a #| b", "f(1 #| a  b |#, 2)"],
  ["pyret", "f(1 #| one |#, 2)", "a #| b |# c", "f(1 #| a #| b |# c |#, 2)"],
  ["wescheme", "#| one |#\n(f 1)", "a #| b", "#| a  b |#\n(f 1)"],
  ["rust", "fn f() { g(1 /* a */); }", "b /* c", "fn f() { g(1 /* b  c */); }"],
  // (they do not here)
  ["javascript", "f(1 /* a */, 2)", "b /* c", "f(1 /* b /* c */, 2)"],
  ["javascript", "f(1 /* a */, 2)", "b /* c */ d", "f(1 /* b /* c  d */, 2)"],
  ["css", "/* a */\nb { top: 0; }", "b */ c", "/* b  c */\nb { top: 0; }"],
])("%s: %j with the comment %j", (lang, source, words, want) => {
  expect(edited(lang, source, words)).toBe(want);
});

test("a comment block of its own keeps its level too", () => {
  const ed = make("lua", "--[==[ one ]==]\n\nf(1)\n");
  ed.setComment(ed.roots()[0], "two");
  expect(text(ed)).toBe("--[==[ two ]==]\n\nf(1)\n");
});

test("the signs of a block comment", () => {
  const { syntax } = luaTable;
  expect(blockSigns(syntax, "--[[ a ]]")).toEqual(["--[[", "]]"]);
  expect(blockSigns(syntax, "x --[==[ a ]==]", 2)).toEqual(["--[==[", "]==]"]);
  for (const line of ["-- a", "--[ a", "--[= a", "--[==", "--", ""])
    expect(blockSigns(syntax, line)).toBeUndefined();
  expect(isLineComment(luaTable, "--[==[ a ]==]")).toBe(false);
  expect(isLineComment(luaTable, "--[= a")).toBe(true);
});

test("the brackets in a comment with a level are text", () => {
  expect(balanceOf("f( --[=[ ( \n ]] ) ( ]=] )", luaTable)).toEqual({
    free: [],
    open: [],
  });
});

test("a moved block takes its comment with a level along on its line", () => {
  const ed = make("lua", "f(1 --[=[ one ]=], 2, 3)\n");
  const args = ed.roots()[0].slots.find((s) => s.nodes.length > 1)!;
  ed.moveNode(args.nodes[0], { slot: args, index: args.nodes.length });
  expect(text(ed)).toBe("f(2, 3, 1 --[=[ one ]=])\n");
});

// a comment of each kind, its words, and what it becomes with other ones
const KINDS: [string, string, string, string, string][] = [
  ["csharp", "/// <b>one</b>", "<b>one</b>", "two", "/// two"],
  ["csharp", "///one", "one", "two", "///two"],
  ["csharp", "#region One", "region One", "region Two", "#region Two"],
  ["cpp", "//!< one", "one", "two", "//!< two"],
  ["css", "/*! one */", "one", "two", "/*! two */"],
  ["go", "//go:build linux", "go:build linux", "go:build js", "//go:build js"],
  ["html", "<!--one-->", "one", "two", "<!--two-->"],
  ["html", "<!-- a\n  b -->", "a\n  b", "c\n  d", "<!-- c\n  d -->"],
  ["java", "/** one */", "one", "two", "/** two */"],
  ["javascript", "//one", "one", "two", "//two"],
  ["javascript", "/***** one *****/", "one", "two", "/***** two *****/"],
  ["lua", "--- one", "one", "two", "--- two"],
  ["lua", "---@param x", "@param x", "@param y", "---@param y"],
  // (glued to the sign it would open another comment)
  ["lua", "--one", "one", "[[ two", "-- [[ two"],
  ["pyret", "#one", "one", "| two", "# | two"],
  ["python", "#!/bin/env one", "!/bin/env one", "!/bin/two", "#!/bin/two"],
  ["python", "## one", "one", "two", "## two"],
  ["rust", "/// one", "one", "two", "/// two"],
  ["rust", "//! one", "one", "two", "//! two"],
  ["rust", "/** one */", "one", "two */ three", "/** two  three */"],
  ["sql", "/*+ one */", "+ one", "+ two", "/*+ two */"],
  ["wescheme", ";;; one", "one", "two", ";;; two"],
  ["wescheme", "#;(g 1)", "(g 1)", "(g 2)", "#;(g 2)"],
  ["wescheme", "#; (g 1)", "(g 1)", "x", "#; x"],
  // (what is not one expression would not all be commented out)
  ["wescheme", "#;(g 1)", "(g 1)", "two words", "#| two words |#"],
  ["wescheme", "#;(g 1)", "(g 1)", "(g", "#| (g |#"],
];
const AFTER: Record<string, string> = {
  csharp: "class A { }",
  cpp: "int x;",
  css: "b { top: 0; }",
  go: "var x = 1",
  html: "<p>x</p>",
  java: "class A { }",
  python: "x = 1",
  pyret: "x = 1",
  rust: "fn f() { }",
  sql: "SELECT 1;",
  wescheme: "(f 1)",
};
const withComment = (lang: string, comment: string) =>
  make(lang, `${comment}\n${AFTER[lang] ?? "f(1)"}\n`);
/** the block the comment goes with, or the comment, when it goes with none */
const holder = (ed: ReturnType<typeof make>) =>
  all(ed).find((n) => ed.commentOf(n)) ??
  all(ed).find((n) => n.kind === "comment")!;

test.each(KINDS)(
  "%s: %j keeps what is around its words",
  (lang, comment, words, other, want) => {
    const ed = withComment(lang, comment);
    const before = text(ed);
    expect(wordsOf(ed.language.table, comment)).toBe(words);
    // (the same words change nothing)
    ed.setComment(holder(ed), words);
    expect(text(ed)).toBe(before);
    ed.setComment(holder(ed), other);
    expect(text(ed)).toBe(before.replace(comment, () => want));
    expect(all(ed).filter((n) => n.kind === "error")).toEqual([]);
    expect(checkBlockEditor(ed)).toEqual([]);
  }
);

const DOC = "/**\n * one\n *   two\n *\n * three\n */";

test.each([
  [DOC, "one\n  two\n\nthree"],
  ["/* one\n * two */", "one\ntwo"],
  ["/*\n * one\n * two\n **/", "one\ntwo"],
  ["/*\n  one\n  two\n*/", "one\n  two"],
  ["/** one\n *\n */", "one"],
  ["/**\n *\n * one\n *\n */", "one"],
  ["/**\n   * one\n   * two\n   */", "one\ntwo"],
])("the words of %j, and the comment put together again", (raw, words) => {
  const { table } = make("javascript", "f(1);").language;
  const parts = commentParts(table, raw);
  expect(parts.words).toBe(words);
  const lines = words
    .split("\n")
    .map((l, i) => (i ? parts.margin + l : l).trimEnd());
  expect("/*" + parts.before + lines.join("\n") + parts.after + "*/").toBe(raw);
  expect(withWords(table, raw, words, () => true)).toBe(raw);
});

test("a doc comment of several lines keeps its lines and their stars", () => {
  const ed = make("javascript", `${DOC}\nf(1);\n`);
  const words = "one\n  2\n\nthree\nfour";
  ed.setComment(holder(ed), words);
  expect(text(ed)).toBe(
    "/**\n * one\n *   2\n *\n * three\n * four\n */\nf(1);\n"
  );
  ed.setComment(holder(ed), "one */ two");
  expect(text(ed)).toBe("/**\n * one  two\n */\nf(1);\n");
});

test("a comment without words gets blanks around new ones", () => {
  for (const [raw, want] of [
    ["//", "// two"],
    ["/**/", "/* two */"],
    ["/***/", "/** two */"],
    ["/**\n *\n */", "/** two */"],
  ]) {
    const ed = make("javascript", `${raw}\nf(1);\n`);
    ed.setComment(holder(ed), "two");
    expect(text(ed)).toBe(`${want}\nf(1);\n`);
  }
});

test("a comment does not take what is glued to it", () => {
  const ed = make("wescheme", "(f #;(g 2)3)");
  ed.setComment(
    all(ed).find((n) => ed.commentOf(n) || n.kind === "comment")!,
    "x"
  );
  expect(text(ed)).toBe("(f #| x |#3)");
});

test("the box of a comment of several lines keeps them", () => {
  const ed = make("javascript", `${DOC}\nf(1);\n`);
  const open = () => {
    ed.focusNode(ed.roots().find((r) => r.kind !== "comment")!);
    key(ed.renderer.element(ed.focusedNode()!), "}", {
      ctrlKey: true,
      shiftKey: true,
      code: "BracketRight",
    });
    return ed.view.dom.querySelector<HTMLTextAreaElement>(
      "textarea.blocks-edit"
    )!;
  };
  let box = open();
  expect(box.value).toBe("one\n  two\n\nthree");
  key(box, "Enter");
  expect(text(ed)).toBe(`${DOC}\nf(1);\n`);
  box = open();
  box.value = "one\nthree";
  key(box, "Enter");
  expect(text(ed)).toBe("/**\n * one\n * three\n */\nf(1);\n");
});

test("the label of a block with a comment is in the language of the editor", () => {
  const ed = make("javascript", "/** hola */\nf(1);\n", {
    editorLocales: { es: spanishEditor },
  });
  const label = () =>
    ed.renderer
      .element(ed.roots().find((r) => r.kind !== "comment")!)
      .getAttribute("aria-label")!;
  expect(label()).toMatch(/, with comment: hola$/);
  ed.setLocale("es");
  expect(label()).toMatch(/, con el comentario: hola$/);
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.setLocale("en");
  expect(label()).toMatch(/, with comment: hola$/);
});

test("text that ends in a line break ends in no comment: it is separated from the next block", () => {
  expect(isLineComment(luaTable, "")).toBe(false);
  const ed = make("javascript", "[1, 2];");
  const list = ed.slotOfNode(all(ed).find((n) => ed.copyText(n) === "1")!)!;
  ed.insertText(list, 0, "0\n");
  expect(text(ed).replace(/\s+/g, " ")).toBe("[0 , 1, 2];");
  expect(checkBlockEditor(ed)).toEqual([]);
});
