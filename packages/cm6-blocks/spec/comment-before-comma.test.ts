/** @jest-environment jsdom */
/*
 * Comments in a list with commas, before the comma, after it, and both. A comma is that of the block before it, also past a comment: it goes
 * with that block, and stays with it when only the comment goes.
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
const PROGRAMS: [lang: string, source: string, sign?: string][] = [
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
];

const listOf = (ed: Editor): Slot =>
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
const choices = <T>(of: T[]): T[][] =>
  of
    .reduce<T[][]>((sets, x) => [...sets, ...sets.map((c) => [...c, x])], [[]])
    .slice(1);

describe.each(PROGRAMS)("%s: %j", (...program) => {
  const [lang, source] = program;
  const parts = listOf(make(lang, source)).nodes.map((n) => ({
    item: isItem(n),
    source: source.slice(n.from, n.to),
  }));
  const items = parts.filter((p) => p.item);
  const outside = commentsIn(lang, source).length - parts.length + items.length;

  function expectList(ed: Editor, want: string[], comments: number): void {
    expect(bare(lang, text(ed))).toBe(withItems(program, want));
    expect(commentsIn(lang, text(ed))).toHaveLength(outside + comments);
    expect(all(ed).filter((n) => n.kind === "error")).toEqual([]);
    expect(checkBlockEditor(ed)).toEqual([]);
    undo(ed.view);
    expect(text(ed)).toBe(source);
  }

  test("any of the blocks and comments taken out", () => {
    for (const gone of choices(parts)) {
      const ed = make(lang, source);
      const { nodes } = listOf(ed);
      ed.removeNodes(nodes.filter((_, i) => gone.includes(parts[i])));
      const kept = parts.filter((p) => !gone.includes(p));
      const left = kept.filter((p) => p.item).map((p) => p.source);
      expectList(ed, left, kept.length - left.length);
    }
  });

  test("a block put in at any place", () => {
    const z = items[0].source.replace(/^\w+/, (w) =>
      /\d/.test(w) ? "9" : "z"
    );
    for (let index = 0; index <= parts.length; index++) {
      const ed = make(lang, source);
      ed.insertText(listOf(ed), index, z);
      const at = parts.slice(0, index).filter((p) => p.item).length;
      const want = items.map((p) => p.source);
      want.splice(at, 0, z);
      expectList(ed, want, parts.length - items.length);
    }
  });

  test("any block moved to any place", () => {
    parts.forEach((moved, i) => {
      if (!moved.item) return;
      for (let index = 0; index <= parts.length; index++) {
        const ed = make(lang, source);
        const slot = listOf(ed);
        ed.moveNode(slot.nodes[i], { slot, index });
        const want = parts.slice(0, index).concat({ ...moved });
        want.push(...parts.slice(index));
        expectList(
          ed,
          want.filter((p) => p.item && p !== moved).map((p) => p.source),
          parts.length - items.length
        );
      }
    });
  });
});

test.each([
  ["f(b /* c */, d);", "b", "f(/* c */ d);"],
  ["f(a, b /* c */, d);", "b", "f(a, /* c */ d);"],
  ["f(a, b /* c */, d);", "/* c */", "f(a, b, d);"],
  ["f(a, b // c\n  , d);", "// c", "f(a, b\n  , d);"],
  ["f(a\n  // c\n  , d);", "// c", "f(a\n  , d);"],
  ["let a, b /* c */, d;", "b", "let a, /* c */ d;"],
  ["let a, b /* c */, d;", "/* c */", "let a, b, d;"],
])("%j without %j is %j", (source, what, want) => {
  const ed = make("javascript", source);
  ed.removeNode(
    all(ed).find((n) => source.slice(n.from, n.to) === what && n.parent)!
  );
  expect(text(ed)).toBe(want);
});
