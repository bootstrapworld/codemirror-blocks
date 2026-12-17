/**
 * What a page can add to the editor that the soak holds it to (jsdom runner): CodeMirror's folding (`codeFolding()`, so that the
 * collapsed blocks and the folds are kept the same: src/editor/fold-sync.ts) and atomic ranges of its own, which lock the blocks wholly
 * inside them (src/editor/atomic-lock.ts). The ranges are set once, from blocks of the first program, and move with the edits.
 */
import { codeFolding, foldedRanges, foldState } from "@codemirror/language";
import {
  type EditorState,
  type Extension,
  RangeSet,
  RangeValue,
  StateEffect,
  StateField,
} from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";

class Locked extends RangeValue {}
const locked = new Locked();
const setLocks = StateEffect.define<{ from: number; to: number }[]>();
const lockField = StateField.define<RangeSet<Locked>>({
  create: () => RangeSet.empty,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects)
      if (e.is(setLocks))
        set = RangeSet.of(
          e.value
            .filter((r) => r.from < r.to)
            .sort((a, b) => a.from - b.from)
            .map((r) => locked.range(r.from, r.to)),
          true
        );
    return set;
  },
  provide: (f) => EditorView.atomicRanges.of((v) => v.state.field(f)),
});

/** the extensions of a sequence's page */
export function pageExtensions(c: {
  folding?: boolean;
  locks?: number;
}): Extension[] {
  return [
    ...(c.folding ? [codeFolding()] : []),
    ...(c.locks !== undefined ? [lockField] : []),
  ];
}

/** lock some blocks of the program (chosen by `rnd`, one in a few of the top-level ones, now and then one inside) */
export function lockSome(
  view: EditorView,
  roots: readonly BNode[],
  rnd: () => number
): void {
  const spans: { from: number; to: number }[] = [];
  for (const r of roots) {
    if (rnd() < 0.3) spans.push({ from: r.from, to: r.to });
    else if (rnd() < 0.15) {
      const inner: BNode[] = [];
      walk(r, (n) => {
        if (n !== r && n.to > n.from) inner.push(n);
      });
      if (inner.length) {
        const n = inner[Math.floor(rnd() * inner.length)];
        spans.push({ from: n.from, to: n.to });
      }
    }
  }
  if (!spans.length && roots.length)
    spans.push({ from: roots[0].from, to: roots[0].to });
  view.dispatch({ effects: setLocks.of(spans) });
}

/** the ranges the page has locked, now */
export function lockRanges(state: EditorState): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const f = state.field(lockField, false);
  if (f)
    for (const it = f.iter(); it.value; it.next())
      out.push({ from: it.from, to: it.to });
  return out;
}

/** the blocks wholly inside a locked range */
export function lockedOf(state: EditorState, roots: readonly BNode[]): BNode[] {
  const ranges = lockRanges(state);
  const out: BNode[] = [];
  if (!ranges.length) return out;
  for (const r of roots)
    walk(r, (n) => {
      if (n.to > n.from && ranges.some((a) => n.from >= a.from && n.to <= a.to))
        out.push(n);
    });
  return out;
}

/**
 * Do CodeMirror's folds and the collapsed blocks agree? A collapsed block that spans lines is folded from the end of its first line, and
 * a fold begins at the end of a line where a collapsed block begins. The first problem, or null. (`was`: the blocks that were collapsed
 * and spanned lines before the step: one that became multi-line by an edit while collapsed is not folded then, and is not held to it.)
 */
export function foldProblem(
  state: EditorState,
  roots: readonly BNode[],
  collapsed: ReadonlySet<number>,
  was: ReadonlySet<number> | null = null
): string | null {
  if (!state.field(foldState, false)) return null;
  const doc = state.doc;
  const starts = new Set<number>(); // line ends where a collapsed block that must be folded begins
  const canFold = new Set<number>(); // line ends where a collapsed block begins
  for (const r of roots)
    walk(r, (n) => {
      if (!collapsed.has(n.id)) return;
      const line = doc.lineAt(n.from);
      if (n.to <= line.to) return;
      // (any collapsed block that spans lines may be folded; one with slots, a comment or an error text must be: a leaf, which the editor does
      // not collapse, can only be one the soak folded)
      canFold.add(line.to);
      if (
        (!was || was.has(n.id)) &&
        (n.slots.length > 0 || n.kind === "comment" || n.kind === "error")
      )
        starts.add(line.to);
    });
  const folds: number[] = [];
  foldedRanges(state).between(0, doc.length, (from) => {
    folds.push(from);
  });
  for (const p of starts)
    if (!folds.includes(p))
      return `a collapsed block starting on line ${doc.lineAt(p).number} has no fold`;
  for (const from of folds)
    if (!canFold.has(from))
      return `a fold at ${from} (line ${doc.lineAt(from).number}) has no collapsed block`;
  return null;
}
