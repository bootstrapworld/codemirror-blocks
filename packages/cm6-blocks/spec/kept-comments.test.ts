/** @jest-environment jsdom */
/*
 * A comment between the blocks of a list is not deleted with them, also where the list cannot be empty and a blank is left (`a, /* c *\/ b { }`: the
 * blank was written over all from the first block to the last). Every such list in the programs of e2e/shown, with a comment put before each of its
 * blocks but the first.
 */
import * as fs from "fs";
import * as path from "path";
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode, Slot } from "../src/model/types";
import { all, make, text } from "./helpers";
import { LANGUAGES } from "./languages";

/** the languages with no such list */
const EMPTY = ["scheme", "wescheme", "json", "html", "xml", "wast", "yaml"];

/** the lists that cannot be empty and have two blocks or more, by the row and the name */
function lists(ed: EditorInternals): Map<string, Slot> {
  const { nodes } = ed.language.table;
  const out = new Map<string, Slot>();
  for (const b of all(ed))
    for (const s of b.slots) {
      const row = nodes[b.rowKey ?? ""]?.slots?.find((q) => q.name === s.name);
      if (row?.required && s.kind !== "one" && !s.pieces && s.nodes.length > 1)
        out.set(`${b.rowKey}.${s.name}`, s);
    }
  return out;
}
const blocksOf = (s: Slot): BNode[] =>
  s.nodes.filter((n) => n.kind !== "comment");

test.each(LANGUAGES.map((l) => [l.id, l.table] as const))("%s", (id, table) => {
  const block = table.syntax?.blockComment;
  const comments = [
    ...(block ? [(k: number) => `${block[0]} c${k} ${block[1]} `] : []),
    ...(table.lineComment
      ? [(k: number, dent: string) => `${table.lineComment} c${k}\n${dent}`]
      : []),
  ];
  const programs = fs
    .readFileSync(path.join(__dirname, `../e2e/shown/${id}.txt`), "utf8")
    .replace(/\n$/, "")
    .split("\n%%\n");
  const done = new Set<string>();
  const ed = make(id, "", { detectStale: false });
  const show = (program: string): void =>
    ed.view.dispatch({
      changes: { from: 0, to: ed.view.state.doc.length, insert: program },
    });
  for (const program of programs) {
    show(program);
    for (const place of lists(ed).keys())
      for (const [kind, comment] of comments.entries()) {
        if (done.has(`${place} ${kind}`)) continue;
        show(program);
        let commented = program;
        const blocks = blocksOf(lists(ed).get(place)!);
        for (let k = blocks.length - 1; k > 0; k--) {
          const at = blocks[k].from;
          const dent = /[ \t]*$/.exec(program.slice(0, at))![0];
          commented =
            commented.slice(0, at) + comment(k, dent) + commented.slice(at);
        }
        show(commented);
        const slot = lists(ed).get(place);
        // (a place where the language takes no such comment)
        if (ed.errorCount() || !slot) continue;
        if (blocksOf(slot).length !== blocks.length) continue;
        done.add(`${place} ${kind}`);
        const gone = blocksOf(slot);
        // (Pyret's `order t: a ascending, #| c |# b descending end`: the comment is in the block, and goes with it)
        const outside = [...commented.matchAll(/\bc(\d+)\b/g)].filter(
          ({ index }) => !gone.some((n) => n.from <= index && index < n.to)
        );
        ed.removeNodes(gone);
        const left = text(ed);
        const about = [place, commented, left];
        const words = [...left.matchAll(/\bc(\d+)\b/g)].map((m) => m[0]);
        expect([about, words]).toEqual([about, outside.map((m) => m[0])]);
        expect([about, checkBlockEditor(ed)]).toEqual([about, []]);
        const errors = ed.errorCount();
        undo(ed.view);
        expect(text(ed)).toBe(commented);
        // (no error that is not there without the comments)
        show(program);
        ed.removeNodes(blocksOf(lists(ed).get(place)!));
        expect([about, errors]).toEqual([about, ed.errorCount()]);
      }
  }
  // (a language whose lists can all be empty: nothing to try)
  expect(done.size > 0).toBe(!EMPTY.includes(id));
});

test.each<[string, string, string[], string]>([
  [
    "python",
    "def f():\n    a\n    # c\n\n    b\n    # d\n",
    ["a", "b"],
    "def f():\n    ___\n    # c\n    # d\n",
  ],
  ["css", "a,\n/* c */\n\nb { }", ["a", "b"], "___\n/* c */ { }"],
  ["go", "var a, // c\n\n b int", ["a", "b"], "var ___ // c\n int"],
  // (a line comment and one after it on the next line)
  [
    "java",
    "class A extends B implements C, // c\n D, /* d */ E { }",
    ["C", "D", "E"],
    "class A extends B implements ___ // c\n /* d */ { }",
  ],
])("%s: %j without %j", (id, program, what, want) => {
  const ed = make(id, program);
  const blocks = what.map((w) =>
    all(ed).find((n) => program.slice(n.from, n.to).trim() === w)!
  );
  ed.removeNodes(blocks);
  expect(text(ed)).toBe(want);
});

test.each<[string, string, string]>([
  // (the comment goes with no block: it stays)
  ["    a\n    # c\n\n    b\n", "    ___\n    # c\n", "g(z, a, b)\n"],
  // (it goes with `b`: it is moved, and is there once)
  ["    a\n\n    # c\n    b\n", "    ___\n", "g(z, a,\n# c\nb)\n"],
])("a move of all of %j", (body, left, call) => {
  const program = `def f():\n${body}\ng(z)\n`;
  const ed = make("python", program);
  const [a, b, z] = ["a", "b", "z"].map((w) =>
    all(ed).find((n) => program.slice(n.from, n.to).trim() === w)!
  );
  ed.moveNodes([a, b], { slot: z.slot!, index: 1 });
  expect(text(ed)).toBe(`def f():\n${left}\n${call}`);
  undo(ed.view);
  expect(text(ed)).toBe(program);
});
