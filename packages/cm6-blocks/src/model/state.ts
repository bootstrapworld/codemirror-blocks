/*
 * What one state of the editor holds of its blocks (`LState`, the value of the field in tree-state.ts). A published state is never changed.
 */
import type { DecorationSet } from "@codemirror/view";
import type { Tree, TreeFragment } from "@lezer/common";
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
