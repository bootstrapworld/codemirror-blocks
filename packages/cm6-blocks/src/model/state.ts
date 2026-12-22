/*
 * What one state of the editor holds of its blocks (`LState`, the value of the field in tree-state.ts), and where its roots are. A published
 * state is never changed.
 */
import type { DecorationSet } from "@codemirror/view";
import type { Tree, TreeFragment } from "@lezer/common";
import type { BlockNode } from "./node";
import type { IdMap } from "./persistent-index";
import type { Starts } from "./persistent-starts";
import type { BNode } from "./types";

/** a range of the text, [from, to] */
export type Span = [number, number];

export interface LState {
  tree: Tree;
  fragments: readonly TreeFragment[];
  roots: BNode[];
  decos: DecorationSet;
  /** where the Lezer error nodes of the tree are, [from, to] (sorted by from) */
  errs: Span[];
  /** what is to be done to the page for the edits that made this state (and those before it that the page does not have yet), newest first */
  patches: PatchList | null;
  /** node id -> id of the root that holds it (persistent: shared with the state before, changed for the roots that an edit rebuilds) */
  ids: IdMap;
  /** root id -> where the root is in `roots` (persistent: changed for the roots that move, which is all those after a root that was added or removed) */
  ranks: IdMap;
  /** where each root starts (persistent: an edit changes the entries of the roots it touches and the one after them; the roots after that are shared as they are) */
  starts: Starts;
  /** a number that is this state's alone (a root's cached start says which state it was read for) */
  stamp: number;
  /** the program node OF THIS STATE: its one slot holds this state's roots (frozen with them), its range is the text of this state. Stage 2c */
  prog: BNode;
}
export interface PatchList {
  ops: (() => void)[];
  prev: PatchList | null;
}

/** where the roots of a state are in its text */
export interface RootPlaces {
  /** by the root's place in `roots` */
  fromAt(i: number): number;
  toAt(i: number): number;
  /** by the root */
  fromOf(r: BNode): number;
  toOf(r: BNode): number;
}
/** The places of the roots of `v`, read from `v` itself: nothing here depends on which state the view holds. */
export function rootPlaces(v: LState): RootPlaces {
  const roots = v.roots as BlockNode[];
  // (a start is a walk of the persistent sums, O(log n): the binary searches over the roots ask the same ones again and again)
  const starts: number[] = new Array<number>(roots.length);
  const startAt = (i: number): number =>
    starts[i] ?? (starts[i] = v.starts.startOf(i));
  const fromAt = (i: number): number => startAt(i) + roots[i].f;
  const toAt = (i: number): number => startAt(i) + roots[i].t;
  const rank = (r: BNode): number => v.ranks.get(r.id) as number;
  return {
    fromAt,
    toAt,
    fromOf: (r) => fromAt(rank(r)),
    toOf: (r) => toAt(rank(r)),
  };
}
