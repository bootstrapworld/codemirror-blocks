/** @jest-environment jsdom */
/*
 * Stage 2d (doc/experiments/cm6-immutable-tree.md): a node holds its offsets relative to its root, and the start of the root is in the state.
 * This is the proof that the relative scheme gives the right numbers: after edits (applied and dropped, in three languages) the position the
 * editor reports for EVERY node of a state, read in that state, is the position in a fresh parse of that state's text (when the text has
 * no Lezer error: a fresh parse can read an error differently), and for every node the text between its offsets is the source it was built
 * from (always).
 */
import type { EditorState } from "@codemirror/state";
import { make } from "./helpers";
import { LANGS, mulberry32 } from "./steps";
import {
  inState,
  treeOf,
  type EditorInternals,
} from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import { walk } from "../src/model/doc";
import { sourceOf as sourceOfNode } from "../src/language/lezer";
import type { BNode } from "../src/model/types";

/** every node of the roots with its place in the tree, one line each: no ids, so two parses of one text give the same lines */
function shape(ed: EditorInternals, st: EditorState): string[] {
  return inState(ed, st, () => {
    const out: string[] = [];
    const go = (n: BNode, d: number): void => {
      out.push(
        `${d} ${n.kind} ${n.from}-${n.to}${n.keywordTo === undefined ? "" : `/${n.keywordTo}`} ${n.value ?? ""}`
      );
      for (const s of n.slots) for (const c of s.nodes) go(c, d + 1);
    };
    for (const r of treeOf(ed, st)) go(r, 0);
    return out;
  });
}
/** the text between a node's offsets is the source it was built from, for every node of the state */
function sourcesAgree(ed: EditorInternals, st: EditorState): string[] {
  const text = st.doc.toString();
  const bad: string[] = [];
  inState(ed, st, () => {
    for (const r of treeOf(ed, st))
      walk(r, (n) => {
        if (n.from < 0 || n.to > text.length || n.from > n.to)
          bad.push(`${n.kind}#${n.id} [${n.from},${n.to}) outside the text`);
        const src = sourceOfNode(n);
        if (src !== undefined && text.slice(n.from, n.to) !== src)
          bad.push(
            `${n.kind}#${n.id} [${n.from},${n.to}) is ${JSON.stringify(text.slice(n.from, n.to))}, built from ${JSON.stringify(src)}`
          );
      });
  });
  return bad;
}
const hasErrors = (lines: string[]): boolean =>
  lines.some((l) => / error /.test(l));
/** the roots are in order and do not overlap, in the state's own offsets */
function rootsInOrder(ed: EditorInternals, st: EditorState): string[] {
  const bad: string[] = [];
  inState(ed, st, () => {
    let end = 0;
    for (const r of treeOf(ed, st)) {
      if (r.from < end || r.to < r.from)
        bad.push(`root #${r.id} [${r.from},${r.to}) after ${end}`);
      end = r.to;
    }
  });
  return bad;
}
function agrees(
  name: string,
  ed: EditorInternals,
  st: EditorState,
  fresh: Map<string, string[]>
): void {
  expect(sourcesAgree(ed, st)).toEqual([]);
  expect(rootsInOrder(ed, st)).toEqual([]);
  const mine = shape(ed, st);
  const text = st.doc.toString();
  let want = fresh.get(text);
  if (!want) {
    const f = make(name, text);
    want = shape(f, f.view.state);
    fresh.set(text, want);
  }
  if (!hasErrors(mine) && !hasErrors(want)) expect(mine).toEqual(want);
}

describe.each(Object.keys(LANGS))("relative offsets (%s)", (name) => {
  const L = LANGS[name];
  test.each([1, 2, 3, 4, 5, 6])(
    "seed %i: random edits, every state kept",
    (seed) => {
      const rnd = mulberry32(seed * 31337);
      const ed = make(name, L.start.join("\n"));
      const fresh = new Map<string, string[]>();
      const seen: EditorState[] = [ed.view.state];
      const pool = [...L.snippets, ...L.words, " ", "\n", "", "x"];
      const edit = (len: number) => {
        const from = Math.floor(rnd() * (len + 1));
        const to = Math.min(
          len,
          from + (rnd() < 0.5 ? 0 : Math.floor(rnd() * 8))
        );
        return { from, to, insert: pool[Math.floor(rnd() * pool.length)] };
      };
      for (let i = 0; i < 40; i++) {
        const st = ed.view.state;
        seen.push(st.update({ changes: edit(st.doc.length) }).state); // made and dropped
        ed.view.dispatch({ changes: edit(st.doc.length) });
        seen.push(ed.view.state);
        agrees(name, ed, ed.view.state, fresh);
        if (i % 10 === 9) for (const s of seen) agrees(name, ed, s, fresh);
      }
      expect(checkBlockEditor(ed)).toEqual([]);
    }
  );
});

describe("relative offsets: the edits that change what the roots are", () => {
  const SRC = Array.from(
    { length: 30 },
    (_, i) => `(f${i} ${i} (g ${i}))`
  ).join("\n");
  const run = (
    src: string,
    edits: { from: number; to?: number; insert: string }[]
  ): void => {
    const ed = make("scheme", src);
    const fresh = new Map<string, string[]>();
    const seen: EditorState[] = [ed.view.state];
    for (const e of edits) {
      ed.view.dispatch({
        changes: {
          from: Math.min(e.from, ed.view.state.doc.length),
          to:
            e.to === undefined
              ? undefined
              : Math.min(e.to, ed.view.state.doc.length),
          insert: e.insert,
        },
      });
      seen.push(ed.view.state);
      agrees("scheme", ed, ed.view.state, fresh);
    }
    for (const s of seen) agrees("scheme", ed, s, fresh);
    expect(checkBlockEditor(ed)).toEqual([]);
  };
  test("a root grows, shrinks, is inserted, deleted, in front and at the end", () => {
    run(SRC, [
      { from: 3, insert: "xxxx" },
      { from: 3, to: 7, insert: "" },
      { from: 0, insert: "(new 1)\n" },
      { from: 0, to: 8, insert: "" },
      { from: SRC.length, insert: "\n(last 9)" },
      { from: SRC.length + 1, to: SRC.length + 9, insert: "" },
      { from: 100, to: 400, insert: "" },
      { from: 20, insert: "\n(a)\n(b)\n(c)\n" },
    ]);
  });
  test("roots merge and split", () => {
    run("(a 1)\n(b 2)\n(c 3)\n(d 4)", [
      { from: 5, to: 7, insert: " " }, // `(a 1) (b 2)`: still two roots
      { from: 4, to: 5, insert: "" }, // the first `)` goes: the first root swallows the next ones
      { from: 4, insert: ")" }, // and comes back: split again
      { from: 0, to: 0, insert: "(" }, // an open paren in front of everything
      { from: 0, to: 1, insert: "" },
    ]);
  });
  test("edits inside the gaps and in comments", () => {
    run("; head\n(a 1)\n\n; between\n(b 2) ; trail\n\n\n(c 3)\n; tail\n", [
      { from: 3, insert: "XX" },
      { from: 14, insert: "   " },
      { from: 20, insert: "more " },
      { from: 30, insert: "\n\n" },
      { from: 0, to: 7, insert: "" },
      { from: 100, insert: "; end" },
    ]);
  });
  test("a CR LF document", () => {
    run("(a 1)\r\n(b 2)\r\n; c\r\n(c 3)\r\n", [
      { from: 3, insert: "9" },
      { from: 0, insert: "(z 0)\r\n" },
      { from: 12, to: 14, insert: "" },
      { from: 100, insert: "(e)\r\n" },
    ]);
  });
});
