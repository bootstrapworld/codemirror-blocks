/** @jest-environment jsdom */
/*
 * Comments in a list with commas, before the comma, after it, and both. A comma is that of the block before it, also past a comment: it goes
 * with that block, and stays with it when only the comment goes. A comment has no comma of its own. (Moves: `comment-moves.test.ts`.)
 */
import { PROGRAMS, choices, commentList, listOf } from "./comment-lists";
import { all, make, text } from "./helpers";

describe.each(PROGRAMS)("%s: %j", (...program) => {
  const [lang, source] = program;
  const { parts, expectList } = commentList(program);

  test("any of the blocks and comments taken out", () => {
    for (const gone of choices(parts)) {
      const ed = make(lang, source);
      const { nodes } = listOf(ed);
      ed.removeNodes(nodes.filter((_, i) => gone.includes(parts[i])));
      const kept = parts.filter((p) => !gone.includes(p));
      expectList(ed, kept, kept.filter((p) => !p.item).length);
    }
  }, 30_000);

  test("a block, or a comment, put in at any place", () => {
    const item = parts.find((p) => p.item)!.source;
    const comment = parts.find((p) => !p.item)!.source;
    const z = item.replace(/^\w+/, (w) => (/\d/.test(w) ? "9" : "z"));
    const comments = parts.filter((p) => !p.item).length;
    for (let index = 0; index <= parts.length; index++) {
      const before = parts.slice(0, index);
      const after = parts.slice(index);
      const ed = make(lang, source);
      ed.insertText(listOf(ed), index, z);
      expectList(ed, [...before, { item: true, source: z }, ...after]);
      ed.insertText(listOf(ed), index, comment);
      expectList(ed, parts, comments + 1);
    }
  }, 30_000);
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
