/** @jest-environment jsdom */
/*
 * Stage 2c (doc/experiments/cm6-immutable-tree.md): `parentOf`, `slotOf`, `placeOf`, `posOf`, `rangeOf` and `nodeAt` are pure functions of a STATE
 * and a node: no `inState`, no editor global. For every state seen (applied, and made and dropped, in three languages) they agree with a brute
 * force walk of that state's roots and (when the text has no Lezer error) with a fresh parse of its text; and an OLD state keeps answering with
 * its own roots after later edits (old states are immutable).
 */
import type { EditorState } from "@codemirror/state";
import { make } from "./helpers";
import { LANGS, mulberry32 } from "./steps";
import {
  nodeInState,
  parentOf,
  placeOf,
  posOf,
  programOf,
  rangeOf,
  slotOf,
  nodeAt,
  treeOf,
  type EditorInternals,
} from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";

/** one line per node of the state, from the API alone; `fail` collects what disagrees with the brute force walk */
function describeState(
  ed: EditorInternals,
  st: EditorState,
  fail: string[]
): string[] {
  const out: string[] = [];
  const prog = programOf(ed, st);
  const roots = treeOf(ed, st);
  if (prog.slots[0].nodes !== roots) fail.push("program slot is not the roots");
  const all: { n: BNode; from: number; to: number; depth: number }[] = [];
  const go = (
    n: BNode,
    parent: BNode,
    slot: number,
    idx: number,
    path: { slot: number; index: number }[],
    rank: number,
    depth: number
  ): void => {
    const r = rangeOf(ed, st, n);
    const nm = `${n.kind}#${n.id}`;
    if (!r) return void fail.push(`${nm} has no range`);
    if (parentOf(ed, st, n) !== parent) fail.push(`${nm} parent`);
    if (parentOf(ed, st, n.id) !== parent) fail.push(`${nm} parent by id`);
    if (slotOf(ed, st, n) !== parent.slots[slot]) fail.push(`${nm} slot`);
    if (parent.slots[slot].nodes[idx] !== n) fail.push(`${nm} walk`);
    if (posOf(ed, st, n) !== r.from || posOf(ed, st, n.id) !== r.from)
      fail.push(`${nm} pos`);
    const pl = placeOf(ed, st, n);
    if (
      !pl ||
      pl.rank !== rank ||
      pl.root !== roots[rank] ||
      JSON.stringify(pl.path) !== JSON.stringify(path)
    )
      fail.push(`${nm} place`);
    if (nodeInState(ed, st, n.id) !== n) fail.push(`${nm} by id`);
    all.push({ n, from: r.from, to: r.to, depth });
    out.push(
      `${path.map((p) => `${p.slot}.${p.index}`).join("/")} ${n.kind} ${r.from}-${r.to} ${n.value ?? ""}`
    );
    n.slots.forEach((s, si) =>
      s.nodes.forEach((c, ci) =>
        go(c, n, si, ci, [...path, { slot: si, index: ci }], rank, depth + 1)
      )
    );
  };
  roots.forEach((r, i) => go(r, prog, 0, i, [], i, 0));
  const len = st.doc.length;
  if (rangeOf(ed, st, prog)?.to !== len) fail.push("program range");
  for (let p = 0; p <= len; p++) {
    let want: BNode | null = null;
    let best = -1;
    for (const a of all)
      if (a.from <= p && p < a.to && a.depth > best) {
        want = a.n;
        best = a.depth;
      }
    if (nodeAt(ed, st, p) !== want) fail.push(`nodeAt(${p})`);
  }
  return out;
}

describe.each(Object.keys(LANGS))("state-addressed reads (%s)", (name) => {
  const L = LANGS[name];
  test.each([1, 2, 3, 4])(
    "seed %i: every state agrees with a walk, with a fresh parse, and keeps doing so",
    (seed) => {
      const rnd = mulberry32(seed * 7919);
      const ed = make(name, L.start.join("\n"));
      const pool = [...L.snippets, ...L.words, " ", "\n", "", "x"];
      const edit = (len: number) => {
        const from = Math.floor(rnd() * (len + 1));
        const to = Math.min(
          len,
          from + (rnd() < 0.5 ? 0 : Math.floor(rnd() * 8))
        );
        return { from, to, insert: pool[Math.floor(rnd() * pool.length)] };
      };
      const seen: { st: EditorState; lines: string[] }[] = [];
      const see = (st: EditorState): void => {
        const fail: string[] = [];
        const lines = describeState(ed, st, fail);
        expect(fail).toEqual([]);
        const text = st.doc.toString();
        if (!lines.some((l) => / error /.test(l))) {
          const f = make(name, text);
          const want = describeState(f, f.view.state, []);
          if (!want.some((l) => / error /.test(l))) expect(lines).toEqual(want);
        }
        seen.push({ st, lines });
      };
      see(ed.view.state);
      for (let i = 0; i < 30; i++) {
        const st = ed.view.state;
        see(st.update({ changes: edit(st.doc.length) }).state); // dropped
        ed.view.dispatch({ changes: edit(st.doc.length) });
        see(ed.view.state);
        // a state made from an OLD one (not the one the view holds): no global is read, and it is as right as the others
        const o = seen[Math.floor(rnd() * seen.length)].st;
        see(o.update({ changes: edit(o.doc.length) }).state);
      }
      // the old states answer as they did, with their own roots
      for (const s of seen) {
        const fail: string[] = [];
        expect(describeState(ed, s.st, fail)).toEqual(s.lines);
        expect(fail).toEqual([]);
      }
    }
  );
});
