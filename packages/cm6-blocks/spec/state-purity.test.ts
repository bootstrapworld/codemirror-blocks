/** @jest-environment jsdom */
/*
 * The tree field is PURE: `field.update(value, tr)` never writes to a node that the previous value can reach, so a state that is computed and
 * never applied (`state.update(...).state`, what a transaction filter, a test or a plugin does), or one that an applied transaction replaced,
 * leaves the live tree as it was. Nodes that an edit moves are copied (same id, new object); roots before the edit are shared.
 * (Before 2026-11-30 the field edited the live nodes in place and this file pinned that the corruption was reachable: see the experiments
 * doc, 'Immutable tree, stage 1'.)
 */
import { make, snapshot, snapshotIn } from "./helpers";
import { LANGS, mulberry32 } from "./steps";
import { inState, nodeInState, treeOf } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import { walk } from "../src/model/doc";
import type { EditorState } from "@codemirror/state";
import type { BNode } from "../src/model/types";

const SRC = "(a 1)\n(b 2)\n(c 3)\n";

describe("a state that is computed and never applied", () => {
  test("is not reachable: the live nodes are those of the live state", () => {
    const ed = make("scheme", SRC);
    const before = snapshot(ed.doc.program.slots[0].nodes);
    const live = ed.view.state;
    const dropped = ed.view.state.update({
      changes: [
        { from: 0, insert: "(z 0)\n" },
        { from: 9, to: 10, insert: "9" },
      ],
    }).state;
    expect(dropped.doc.length).toBeGreaterThan(live.doc.length);
    // the dropped state has a tree of its own, with the new text's offsets
    expect(treeOf(ed, dropped).length).toBe(4);
    expect(snapshotIn(ed, dropped)).not.toEqual(before);
    // the live one is as it was, through the editor and through its state
    expect(snapshot(ed.doc.program.slots[0].nodes)).toEqual(before);
    expect(snapshotIn(ed, live)).toEqual(before);
    expect(ed.doc.byId.size).toBeGreaterThan(0);
    expect(checkBlockEditor(ed)).toEqual([]);
    // and the editor goes on from the live state: an edit after the dropped one reads the live tree
    ed.view.dispatch({ changes: { from: 9, to: 10, insert: "8" } });
    expect(ed.view.state.doc.toString()).toBe("(a 1)\n(b 8)\n(c 3)\n");
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("the page is not patched for it either", () => {
    const ed = make("scheme", SRC);
    const html = ed.view.dom.innerHTML;
    ed.view.state.update({ changes: { from: 8, to: 9, insert: "(x y)" } });
    ed.view.state.update({ changes: { from: 0, to: 6 } });
    expect(ed.view.dom.innerHTML).toBe(html);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("an applied transaction leaves the state before it as it was", () => {
    const ed = make("scheme", SRC);
    const s0 = ed.view.state;
    const snap0 = snapshotIn(ed, s0);
    const last = ed.roots()[2];
    ed.view.dispatch({ changes: { from: 0, insert: "(z 0)\n" } });
    expect(snapshotIn(ed, s0)).toEqual(snap0);
    // the root after the edit is SHARED (stage 2d: its offsets are relative to its start, which the new state has): the same object, and
    // its position is read in the state that is asked
    const now = ed.roots()[3];
    expect(now).toBe(last);
    expect(now.from).toBe(18);
    expect(inState(ed, s0, () => last.from)).toBe(12);
    expect(ed.latest(last)).toBe(now);
    // a root before the edit is shared by the two states
    const prev = treeOf(ed, ed.view.state);
    ed.view.dispatch({
      changes: { from: ed.view.state.doc.length, insert: "(d 4)\n" },
    });
    expect(ed.roots()[0]).toBe(prev[0]);
    expect(ed.roots().length).toBe(prev.length + 1);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("a frozen tree: no write to a published node gets through", () => {
    const ed = make("scheme", SRC);
    const r = ed.roots()[0];
    expect(Object.isFrozen(r)).toBe(true);
    expect(() => {
      (r as { from: number }).from = 99;
    }).toThrow();
    expect(() => r.slots[0].nodes.push(r)).toThrow();
  });
});

/** every state there was keeps the tree it had: random edits, applied or dropped, in each language */
describe.each(Object.keys(LANGS))("random edits (%s)", (name) => {
  const L = LANGS[name];
  test.each([1, 2, 3, 4, 5, 6])("seed %i", (seed) => {
    const rnd = mulberry32(seed * 7919);
    const ed = make(name, L.start.join("\n"));
    const seen: { state: EditorState; snap: string[] }[] = [];
    const remember = (state: EditorState): void => {
      seen.push({ state, snap: snapshotIn(ed, state) });
    };
    remember(ed.view.state);
    const edit = (
      len: number
    ): { from: number; to: number; insert: string } => {
      const from = Math.floor(rnd() * (len + 1));
      const to = Math.min(
        len,
        from + (rnd() < 0.5 ? 0 : Math.floor(rnd() * 6))
      );
      const pool = [...L.snippets, " ", "\n", "(", ")", "", "x"];
      return { from, to, insert: pool[Math.floor(rnd() * pool.length)] };
    };
    for (let i = 0; i < 40; i++) {
      const st = ed.view.state;
      const e = edit(st.doc.length);
      // a transaction that is made and dropped: a state with a tree of its own, the live one untouched
      const dropped = st.update({ changes: e }).state;
      remember(dropped);
      if (rnd() < 0.6) {
        const e2 = edit(st.doc.length);
        ed.view.dispatch({ changes: e2 });
        remember(ed.view.state);
      }
      if (rnd() < 0.15 && ed.view.state.doc.length)
        ed.view.dispatch({ changes: { from: 0, to: 1 } });
      for (const s of seen) expect(snapshotIn(ed, s.state)).toEqual(s.snap);
      if (i % 8 === 7) expect(checkBlockEditor(ed)).toEqual([]);
    }
    expect(checkBlockEditor(ed)).toEqual([]);
  });
});

/** the id index of every state agrees with a walk of that state's roots (the same nodes, and null for an id the state does not have) */
describe.each(Object.keys(LANGS))("id index of every state (%s)", (name) => {
  const L = LANGS[name];
  test.each([1, 2, 3, 4, 5, 6])("seed %i", (seed) => {
    const rnd = mulberry32(seed * 104729);
    const ed = make(name, L.start.join("\n"));
    const seen: EditorState[] = [ed.view.state];
    const everId = new Set<number>();
    // (plain comparisons, asserted once: this runs for millions of nodes and ids, and an `expect` for each was most of the file's time)
    const wrong: string[] = [];
    const agree = (st: EditorState): void => {
      const truth = new Map<number, unknown>();
      for (const r of treeOf(ed, st))
        walk(r, (n) => {
          if (truth.has(n.id)) wrong.push(`id ${n.id} is used twice`);
          truth.set(n.id, n);
          everId.add(n.id);
        });
      for (const [id, n] of truth)
        if (nodeInState(ed, st, id) !== n)
          wrong.push(`id ${id} is not found as its node`);
      for (const id of everId)
        if (!truth.has(id) && nodeInState(ed, st, id) !== null)
          wrong.push(`id ${id} is found in a state that does not have it`);
    };
    for (let i = 0; i < 40; i++) {
      const st = ed.view.state;
      const len = st.doc.length;
      const from = Math.floor(rnd() * (len + 1));
      const pool = [...L.snippets, " ", "\n", "(", ")", "", "x"];
      const e = {
        from,
        to: Math.min(len, from + (rnd() < 0.5 ? 0 : Math.floor(rnd() * 6))),
        insert: pool[Math.floor(rnd() * pool.length)],
      };
      seen.push(st.update({ changes: e }).state); // (made and dropped)
      if (rnd() < 0.6) {
        ed.view.dispatch({ changes: e });
        seen.push(ed.view.state);
      }
      if (rnd() < 0.15 && ed.view.state.doc.length)
        ed.view.dispatch({ changes: { from: 0, to: 1 } });
      if (i % 5 === 4) for (const s of seen) agree(s);
    }
    for (const s of seen) agree(s);
    expect(wrong.slice(0, 10)).toEqual([]);
    // (the rank of a root always says where it is: the map of a state's roots, the fallback, was never needed)
    expect(ed.stats().indexStatesBuilt).toBe(0);
    expect(checkBlockEditor(ed)).toEqual([]);
  });
});

describe("the stale-read detector", () => {
  const props = (n: { from: number }): PropertyDescriptor =>
    Object.getOwnPropertyDescriptor(n, "parent") as PropertyDescriptor;
  test("off: a node's fields are plain values (no accessor is installed, so a read costs what it always did)", () => {
    const ed = make("scheme", SRC, { detectStale: false });
    ed.view.dispatch({ changes: { from: 0, insert: "(z 0)\n" } });
    const all: { from: number }[] = [];
    for (const r of ed.roots()) {
      const go = (n: BNode): void => {
        all.push(n);
        n.slots.forEach((s) => s.nodes.forEach(go));
      };
      go(r);
    }
    expect(all.length).toBeGreaterThan(4);
    for (const n of all) {
      expect(props(n).get).toBeUndefined();
      expect("value" in props(n)).toBe(true);
    }
  });
  test("on: a node of a replaced root throws when read, a node of a kept root does not", () => {
    const ed = make("scheme", SRC);
    const [first, , last] = ed.roots();
    const inner = last.slots[0].nodes[0];
    expect(props(inner).get).toBeDefined();
    ed.view.dispatch({ changes: { from: SRC.length - 3, insert: "z" } });
    expect(ed.roots()).not.toContain(last);
    expect(() => inner.from).toThrow(/a stale read/);
    expect(() => last.to).toThrow(/a stale read/);
    expect(ed.roots()).toContain(first);
    expect(() => first.from).not.toThrow();
  });
});
