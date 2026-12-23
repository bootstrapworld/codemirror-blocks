/*
 * Lists with commas and comments in them, for `comment-before-comma.test.ts` and `comment-moves.test.ts`: what the list of a program holds, and
 * what the program has to be with other blocks in it.
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { BNode, Slot } from "../src/model/types";
import { all, make, text } from "./helpers";

type Editor = ReturnType<typeof make>;

const C_LIKE = /\/\/.*|\/\*[^]*?\*\//g;
const COMMENTS: Record<string, RegExp> = {
  python: /#.*/g,
  lua: /--\[\[[^]*?\]\]|--.*/g,
  pyret: /#\|[^]*?\|#|#.*/g,
  css: /\/\*[^]*?\*\//g,
};
const commentsIn = (lang: string, source: string): string[] =>
  source.match(COMMENTS[lang] ?? C_LIKE) ?? [];
/** the text without comments and blanks (nor, in Go, a comma at the end of a list: one that is there stays) */
const bare = (lang: string, source: string): string => {
  const s = source.replace(COMMENTS[lang] ?? C_LIKE, "").replace(/\s/g, "");
  return lang === "go" ? s.replace(/,(?=\))/g, "") : s;
};

/** a program, and the list to work on: the first one with a comment in it. `sign`: what is before its first block goes with the last */
export const PROGRAMS: [lang: string, source: string, sign?: string][] = [
  ["javascript", "f(b /* 1 */, d);"],
  ["javascript", "f(a, b /* 1 */, d);"],
  ["javascript", "f(a, b // 1\n, d);"],
  ["javascript", "f(a /* 1 */ /* 2 */, b, c);"],
  ["javascript", "f(a /* 1 */, /* 2 */ b, /* 3 */ c);"],
  ["javascript", "f(a // 1\n /* 2 */, b);"],
  ["javascript", "f(a, b /* 1 */,);"],
  ["javascript", "[a, // 1\n  b // 2\n  , c /* 3 */];"],
  ["javascript", "f(b, /* 1 */ c);"],
  ["javascript", "f(/* 1 */ c);"],
  ["javascript", "f(// 1\n b, // 2\n c,);"],
  ["javascript", "x = { a: 1 /* 1 */, b /* 2 */, c: 3 };"],
  ["javascript", "function f(a /* 1 */, b, /* 2 */ c) {}"],
  ["javascript", "let a, b /* 1 */, c, d /* 2 */, e;", ","],
  ["python", "f(a, b # 1\n , c)\n"],
  ["python", "f(\n    a, # 1\n    b # 2\n    , c,\n)\n"],
  ["python", "[a # 1\n  # 2\n  , b, # 3\n  c]\n"],
  ["python", "{1: 2 # 1\n , 3: 4, # 2\n 5: 6}\n"],
  ["python", "def f(a, b # 1\n  , c): pass\n"],
  ["java", "class A { int x = f(a /* 1 */, b, /* 2 */ d); }"],
  ["java", "class A { int[] x = {a, b /* 1 */, d /* 2 */,}; }"],
  ["csharp", "class A { int x = f(a /* 1 */, b, /* 2 */ d); }"],
  ["cpp", "int x = f(a /* 1 */, b, /* 2 */ d);"],
  ["rust", "fn f(a: u8 /* 1 */, b: u8, /* 2 */ c: u8) {}"],
  ["go", "func f() { g(a /* 1 */, b, /* 2 */ c) }"],
  ["go", "func f() { g(a, b, // 1\n\tc, // 2\n) }"],
  ["lua", "f(a --[[ 1 ]], b, -- 2\n c)"],
  ["pyret", "f(a #| 1 |#, b, #| 2 |# c)"],
  ["css", "a { font: a /* 1 */, b, /* 2 */ c; }"],
  // (after the sign of the list)
  ["go", "func f() { var x, y = /* 1 */ a, b }", "="],
  ["lua", "local x, y = --[[ 1 ]] a, b", "="],
  ["lua", "local x, y = --[[ 1 ]] a, --[[ 2 ]] b", "="],
];

export const listOf = (ed: Editor): Slot =>
  all(ed)
    .flatMap((n) => n.slots)
    .find(
      (s) => s.kind === "list" && s.nodes.some((n) => n.kind === "comment")
    )!;
const isItem = (n: BNode): boolean => n.kind !== "comment";

/** the program with `items` in its list, without comments and blanks */
function withItems(
  [lang, source, sign]: (typeof PROGRAMS)[number],
  items: string[]
): string {
  const { nodes } = listOf(make(lang, source));
  const first = nodes[0].from;
  const last = nodes.filter(isItem).pop()!.to;
  let before = bare(lang, source.slice(0, first));
  if (!items.length && sign) before = before.slice(0, -sign.length);
  const comma = bare(lang, source.slice(last)).startsWith(",");
  const after = bare(lang, source.slice(last)).slice(comma ? 1 : 0);
  return (
    before +
    items.map((i) => bare(lang, i)).join(",") +
    (comma && items.length ? "," : "") +
    after
  );
}

/** every choice of `of` but the empty one */
export const choices = <T>(of: T[]): T[][] =>
  of
    .reduce<T[][]>((sets, x) => [...sets, ...sets.map((c) => [...c, x])], [[]])
    .slice(1);

/** a block or a comment of the list */
export interface Part {
  item: boolean;
  source: string;
}

/** the list of `program`, and the check of an edit of it: `want` is the source of the blocks it has to hold; the edit is undone */
export function commentList(program: (typeof PROGRAMS)[number]) {
  const [lang, source] = program;
  const parts: Part[] = listOf(make(lang, source)).nodes.map((n) => ({
    item: isItem(n),
    source: source.slice(n.from, n.to),
  }));
  const items = parts.filter((p) => p.item);
  const outside = commentsIn(lang, source).length - parts.length + items.length;
  const comments = parts.length - items.length;
  function expectList(ed: Editor, want: Part[], left = comments): void {
    const sources = want.filter((p) => p.item).map((p) => p.source);
    expect(bare(lang, text(ed))).toBe(withItems(program, sources));
    expect(commentsIn(lang, text(ed))).toHaveLength(outside + left);
    expect(all(ed).filter((n) => n.kind === "error")).toEqual([]);
    expect(checkBlockEditor(ed)).toEqual([]);
    if (text(ed) !== source) undo(ed.view);
    expect(text(ed)).toBe(source);
  }
  return { parts, expectList };
}
