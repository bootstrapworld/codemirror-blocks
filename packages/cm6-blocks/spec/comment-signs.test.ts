/** @jest-environment jsdom */
// A comment that is edited keeps the signs it has, and new words cannot close it early.
import { checkBlockEditor } from "../src/editor/check";
import { balanceOf } from "../src/input/structured-typing";
import { blockSigns, isLineComment } from "../src/language/writing";
import { luaTable } from "@bootstrapworld/cmb6-lua";
import { all, make, text } from "./helpers";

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
