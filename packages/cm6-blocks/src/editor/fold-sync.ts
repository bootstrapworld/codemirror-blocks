/*
 * CodeMirror's folds and the editor's collapsed blocks, kept the same.
 *
 * The collapsed blocks are a set of ids (`collapsedField`): the truth. A page that has CodeMirror's own folding (`foldGutter()` or
 * `codeFolding()`, with a fold service from a language package) has a second state, the folded ranges. This keeps the two the same, in
 * every mode, with one translation each way:
 *
 *  - a fold or unfold (the gutter's arrow, the fold keys) of a range that is the fold of a block collapses or expands that block;
 *  - a collapse or expansion of a block (a click, a key, `collapse()`, `collapseAll()`) folds or unfolds the range of that block.
 *
 * Both effects stay in the transaction, so the gutter's arrow shows what the block is. In blocks mode the fold's replacement is under the
 * blocks and is not seen. Nothing happens on a page without CodeMirror's folding (its fold state is not there to be asked).
 *
 * The range of a block is what the page's fold service gives for the line the block starts on, when that is the fold of this block
 * (the gutter then finds its fold); else the block's own: from the end of its first line to just inside its closer.
 *
 * Which block a fold is of cannot always be told from its range (an `if` and its `body` have the same one), so the range each collapsed
 * block was folded at is kept (`foldMap`, moved by the edits) and an unfold takes that range off.
 */
import {
  foldEffect,
  foldable,
  foldedRanges,
  foldState,
  unfoldEffect,
} from "@codemirror/language";
import {
  EditorState,
  type Extension,
  StateEffect,
  StateField,
} from "@codemirror/state";
import { ViewPlugin, type ViewUpdate } from "@codemirror/view";
import type { BNode } from "../model/types";
import { changeCollapsed, collapsedField, setCollapsed } from "./id-state";

export interface FoldSyncHost {
  ready(): boolean;
  nodeAt(state: EditorState, pos: number): BNode | null;
  rangeOf(state: EditorState, n: BNode): { from: number; to: number } | null;
  parentOf(state: EditorState, n: BNode): BNode | null;
  /** the node of an id in the tree of a state */
  resolve(state: EditorState, id: number): BNode | undefined;
  /** can the node be collapsed? */
  foldable(n: BNode): boolean;
}

type Range = { from: number; to: number };

const CLOSE = ")]}";

/** the block that a fold of `r` is the fold of: the innermost collapsible block around it that starts on the line it starts on */
function nodeForRange(
  h: FoldSyncHost,
  st: EditorState,
  r: Range
): BNode | null {
  if (r.from >= r.to || r.to > st.doc.length) return null;
  const line = st.doc.lineAt(r.from);
  let n =
    h.nodeAt(st, r.from) ?? (r.from > 0 ? h.nodeAt(st, r.from - 1) : null);
  for (; n && n.kind !== "program"; n = h.parentOf(st, n)) {
    const nr = h.rangeOf(st, n);
    if (!nr) return null;
    // (a block that started on an earlier line is not the one this fold opens)
    if (nr.from < line.from) return null;
    if (nr.from <= r.from && nr.to >= r.to && h.foldable(n)) return n;
  }
  return null;
}

/** the range that folds `n` */
function foldRangeFor(
  h: FoldSyncHost,
  st: EditorState,
  n: BNode
): Range | null {
  const nr = h.rangeOf(st, n);
  if (!nr) return null;
  const line = st.doc.lineAt(nr.from);
  const svc = foldable(st, line.from, line.to);
  if (svc && nodeForRange(h, st, svc)?.id === n.id) return svc;
  if (nr.to <= line.to) return null; // (one line, and the page's fold service has none for it)
  const last = st.doc.sliceString(nr.to - 1, nr.to);
  const to = CLOSE.includes(last) ? nr.to - 1 : nr.to;
  return to > line.to ? { from: line.to, to } : null;
}

/** the range each collapsed block was folded at (a fold that is the fold of two blocks is in it twice) */
const foldMap = StateField.define<ReadonlyMap<number, Range>>({
  create: () => new Map(),
  update(m, tr) {
    const notes = tr.effects.filter((e) => e.is(noteFold));
    const moved = tr.docChanged && m.size > 0;
    if (!moved && !notes.length) return m;
    const out = new Map<number, Range>();
    for (const [id, r] of m) {
      if (!moved) out.set(id, r);
      else {
        const from = tr.changes.mapPos(r.from, 1);
        const to = tr.changes.mapPos(r.to, -1);
        if (from < to) out.set(id, { from, to });
      }
    }
    for (const e of notes) {
      const v = e.value as { id: number; range: Range | null };
      if (v.range) out.set(v.id, v.range);
      else out.delete(v.id);
    }
    return out;
  },
});
/** the range a block was folded at, or that it no longer is */
const noteFold = StateEffect.define<{ id: number; range: Range | null }>();

const same = (a: Range, b: Range) => a.from === b.from && a.to === b.to;
/** is there a fold of exactly this range? */
function folded(st: EditorState, r: Range): boolean {
  let yes = false;
  foldedRanges(st).between(r.from, r.from, (from, to) => {
    if (from === r.from && to === r.to) yes = true;
  });
  return yes;
}

/** keep CodeMirror's folds and the collapsed blocks the same (see the top of this file) */
export function foldSync(h: FoldSyncHost): Extension {
  const extender = EditorState.transactionExtender.of((tr) => {
    const st = tr.startState;
    if (!st.field(foldState, false) || !h.ready()) return null;
    const have = st.field(collapsedField);
    const recorded = st.field(foldMap);
    const out: StateEffect<unknown>[] = [];

    // a fold or unfold of CodeMirror's: the block collapses or expands
    if (!tr.docChanged) {
      const add: number[] = [];
      const remove: number[] = [];
      for (const e of tr.effects) {
        if (e.is(foldEffect)) {
          const n = nodeForRange(h, st, e.value);
          if (n && !have.has(n.id) && !add.includes(n.id)) {
            add.push(n.id);
            out.push(noteFold.of({ id: n.id, range: e.value }));
          }
        } else if (e.is(unfoldEffect)) {
          // (every block folded at this range, and the one it is the fold of)
          const ids = new Set<number>();
          for (const [id, r] of recorded) if (same(r, e.value)) ids.add(id);
          const n = nodeForRange(h, st, e.value);
          if (n) ids.add(n.id);
          for (const id of ids)
            if (have.has(id) && !remove.includes(id)) {
              remove.push(id);
              out.push(noteFold.of({ id, range: null }));
            }
        }
      }
      if (add.length || remove.length)
        out.push(changeCollapsed.of({ add, remove }));
    }

    // a collapse or expansion: the range folds or unfolds
    const fold: number[] = [];
    const unfold: number[] = [];
    for (const e of tr.effects) {
      if (e.is(changeCollapsed)) {
        for (const id of e.value.add ?? []) if (!have.has(id)) fold.push(id);
        for (const id of e.value.remove ?? [])
          if (have.has(id)) unfold.push(id);
      } else if (e.is(setCollapsed)) {
        for (const id of e.value) if (!have.has(id)) fold.push(id);
        for (const id of have) if (!e.value.has(id)) unfold.push(id);
      }
    }
    const place = (r: Range): Range | null => {
      if (!tr.docChanged) return r;
      const from = tr.changes.mapPos(r.from, 1);
      const to = tr.changes.mapPos(r.to, -1);
      return from < to ? { from, to } : null;
    };
    // (sorted by position: CodeMirror adds the ranges of the folds of one transaction at once, and a range set is built in order)
    const toFold: Range[] = [];
    const noted = new Map<number, Range>();
    for (const id of fold) {
      const n = h.resolve(st, id);
      if (!n) continue;
      const r = foldRangeFor(h, st, n);
      const p = r && place(r);
      if (!p) continue;
      noted.set(id, r);
      if (!folded(st, r) && !toFold.some((x) => same(x, p))) toFold.push(p);
    }
    toFold.sort((a, b) => a.from - b.from || a.to - b.to);
    for (const p of toFold) out.push(foldEffect.of(p));
    for (const [id, range] of noted) out.push(noteFold.of({ id, range }));

    // (a fold that two blocks share stays while one of them is collapsed)
    const stays = new Set(have);
    for (const id of unfold) stays.delete(id);
    for (const id of fold) stays.add(id);
    const off: Range[] = [];
    for (const id of unfold) {
      const r = recorded.get(id);
      out.push(noteFold.of({ id, range: null }));
      if (!r) continue;
      let shared = false;
      for (const [other, o] of recorded)
        if (other !== id && stays.has(other) && same(o, r)) shared = true;
      for (const [other, o] of noted)
        if (stays.has(other) && same(o, r)) shared = true;
      const p = place(r);
      if (!shared && p && !off.some((x) => same(x, p))) off.push(p);
    }
    for (const p of off) out.push(unfoldEffect.of(p));
    return out.length ? { effects: out } : null;
  });

  // CodeMirror drops a fold without an effect when the cursor moves into it (or the text of it is deleted): the blocks expand too
  const silentUnfolds = ViewPlugin.fromClass(
    class {
      update(u: ViewUpdate) {
        if (!u.selectionSet && !u.docChanged) return;
        if (!u.startState.field(foldState, false) || !h.ready()) return;
        const before = foldedRanges(u.startState);
        if (!before.size) return;
        const after = foldedRanges(u.state);
        const unfolded = new Set<string>();
        for (const tr of u.transactions)
          for (const e of tr.effects)
            if (e.is(unfoldEffect))
              unfolded.add(`${e.value.from}:${e.value.to}`);
        const recorded = u.startState.field(foldMap);
        const now = u.state.field(collapsedField);
        const gone = new Set<number>();
        before.between(0, u.startState.doc.length, (from, to) => {
          if (unfolded.has(`${from}:${to}`)) return;
          const a = u.changes.mapPos(from, 1);
          const b = u.changes.mapPos(to, -1);
          let kept = false;
          after.between(a, a, (f, t) => {
            if (f === a && t === b) kept = true;
          });
          if (kept || a >= b) return;
          for (const [id, r] of recorded)
            if (same(r, { from, to }) && now.has(id)) gone.add(id);
        });
        if (!gone.size) return;
        const view = u.view;
        // (not in the update: a view cannot be changed while it is being updated)
        queueMicrotask(() => {
          if (view.dom.isConnected)
            view.dispatch({
              effects: changeCollapsed.of({ remove: [...gone] }),
            });
        });
      }
    }
  );
  return [foldMap, extender, silentUnfolds];
}
