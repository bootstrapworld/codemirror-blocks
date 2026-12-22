/*
 * An edit, as the steps that make the next state read it: what it changed, where the old state's roots are in the old text, which of them it
 * touches, and which old root is at a place of the new text.
 */
import type { Transaction } from "@codemirror/state";
import { firstIndex } from "./first-index";
import type { BlockNode } from "./node";
import type { LState, Span } from "./state";
import type { BNode } from "./types";

/** one changed range of an edit: where it was in the old text (A) and where it is in the new one (B) */
export interface ChangedRange {
  fromA: number;
  toA: number;
  fromB: number;
  toB: number;
}

export interface Edit {
  /** the state before it */
  v: LState;
  tr: Transaction;
  /** the text after it */
  s: string;
  /** what it changed, in the order of the text (at least one) */
  changes: readonly ChangedRange[];
  /** where the roots of `v` are in the old text: by their place in `v.roots`, and by the root */
  fromAt(i: number): number;
  toAt(i: number): number;
  fromOf(r: BNode): number;
  toOf(r: BNode): number;
  /** where the old range [from, to] is in the new text (without what was put in at its ends) */
  moved(from: number, to: number): Span;
}

/** The edit `tr` of the state `v`. The places of the old roots are read from `v` itself: nothing here depends on which state the view holds. */
export function editOf(v: LState, tr: Transaction, s: string): Edit {
  const roots = v.roots as BlockNode[];
  // (a start is a walk of the persistent sums, O(log n): the binary searches over the roots ask the same ones again and again)
  const starts: number[] = new Array<number>(roots.length);
  const startAt = (i: number): number =>
    starts[i] ?? (starts[i] = v.starts.startOf(i));
  const fromAt = (i: number): number => startAt(i) + roots[i].f;
  const toAt = (i: number): number => startAt(i) + roots[i].t;
  const rank = (r: BNode): number => v.ranks.get(r.id) as number;
  const changes: ChangedRange[] = [];
  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) =>
    changes.push({ fromA, toA, fromB, toB })
  );
  return {
    v,
    tr,
    s,
    changes,
    fromAt,
    toAt,
    fromOf: (r) => fromAt(rank(r)),
    toOf: (r) => toAt(rank(r)),
    moved: (from, to) => [
      tr.changes.mapPos(from, 1),
      tr.changes.mapPos(to, -1),
    ],
  };
}

export interface OldRoot {
  node: BNode;
  /** where it ends in the new text */
  to: number;
  touched: boolean;
}
export interface OldRoots {
  /**
   * The roots (their places in the old list) that a change is in, and their neighbours. Only another root can be kept as it is: error
   * recovery and the layout rules (Python's indentation, JS's automatic semicolons) let text after a root, or before it, change what is
   * inside it.
   */
  touched: ReadonlySet<number>;
  /** the last of them (-1: there are none) */
  last: number;
  /** the old root that starts at `from` in the new text */
  at(from: number): OldRoot | undefined;
}

export function oldRootsOf(e: Edit): OldRoots {
  const { v, tr, changes, fromAt, toAt, moved } = e;
  const n = v.roots.length;
  const touched = new Set<number>();
  let last = -1;
  for (const c of changes) {
    const first = firstIndex(n, (i) => toAt(i) >= c.fromA);
    const after = firstIndex(n, (i) => fromAt(i) > c.toA);
    last = Math.min(n - 1, after);
    for (let k = Math.max(0, first - 1); k <= last; k++) touched.add(k);
  }
  // A root is looked up when it is asked for (not all of them: that was a pass over every root of the document, with two mapPos each, for
  // each edit). The new position is mapped back, the root found by binary search, and the answer checked the other way round.
  const back = tr.changes.desc.invertedDesc;
  const find = (from: number): OldRoot | undefined => {
    const was = back.mapPos(from, 1);
    const k = firstIndex(n, (i) => fromAt(i) >= was);
    if (k === n || fromAt(k) !== was) return undefined;
    const [now, to] = moved(was, toAt(k));
    return now === from && to > now
      ? { node: v.roots[k], to, touched: touched.has(k) }
      : undefined;
  };
  const found = new Map<number, OldRoot | undefined>();
  return {
    touched,
    last,
    at(from) {
      if (!found.has(from)) found.set(from, find(from));
      return found.get(from);
    },
  };
}
