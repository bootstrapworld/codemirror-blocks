/*
 * Anchors: inside a touched root, a block that no change is near (nor its neighbours), with no Lezer error in its root, and that is in the old
 * tree at the same place (mapped through the change) with the same table row, is NOT built again: the old node is taken as it is (its subtree
 * moved by the change). Only the rest of the root is built and laid over the old root.
 */
import type { Tree } from "@lezer/common";
import type { LezerStats } from "../editor/internals";
import {
  BlockTable,
  cloneTree,
  hasError,
  InnerCand,
  keyOfNode,
} from "../language/lezer";
import { walk } from "./doc";
import type { Edit, OldRoots } from "./edit";
import { ErrorCheck, hasDamage } from "./edit-errors";
import type { BNode } from "./types";

export interface Anchors {
  /** is `n` an old node that was taken into the new tree? */
  has(n: BNode): boolean;
  /**
   * The copy of the old root `o` that a touched root is laid over (the old state is never written to): what the anchors are taken from, what
   * `reconcile` changes, and what the new state holds. It is made when it is first asked for.
   */
  copyOf(o: BNode): BNode;
  /** for `LezerLanguage.fromTree`: a root is about to be built from this row */
  enter(from: number, to: number, key: string): void;
  /** for `LezerLanguage.fromTree`: the old node to take for this block of that root, null to build it */
  inner(c: InnerCand): BNode | null;
}

/** move a tree that is in no state (its offsets are absolute) */
function shiftTree(n: BNode, d: number): void {
  walk(n, (m) => {
    m.from += d;
    m.to += d;
    if (m.keywordTo !== undefined) m.keywordTo += d;
  });
}

/** how deep `n` is in its root (the root is at 1) */
function levelOf(n: BNode): number {
  let level = 0;
  for (let p: BNode | null = n; p; p = p.parent) level++;
  return level;
}

const placeKey = (from: number, to: number, key: string): string =>
  `${from}:${to}:${key}`;

export function createAnchors(
  env: { table: BlockTable; stats: LezerStats; use: boolean },
  e: Edit,
  old: OldRoots,
  tree: Tree,
  errors: ErrorCheck
): Anchors {
  const taken = new Set<BNode>();
  const copies = new Map<BNode, BNode>();
  const copyOf = (o: BNode): BNode => {
    let c = copies.get(o);
    if (!c) copies.set(o, (c = cloneTree(o, null, null, e.fromOf(o))));
    return c;
  };
  const use = env.use && e.changes.length <= 8;
  const touches = (from: number, to: number): boolean =>
    e.changes.some((c) => c.fromB <= to && c.toB >= from);
  /** the blocks inside the old root `o`, by where they are now and their row (null: two are there) */
  const indexOf = (o: BNode): Map<string, BNode | null> => {
    const index = new Map<string, BNode | null>();
    walk(o, (n) => {
      const row = keyOfNode(n);
      if (n === o || row === undefined || n.kind === "error") return;
      const at = placeKey(...e.moved(n.from, n.to), row);
      index.set(at, index.has(at) ? null : n);
    });
    return index;
  };
  /** the copy of the old root that is where the root being built is (null: anchors are not for this root), and its blocks once asked for */
  let current: BNode | null = null;
  let index: Map<string, BNode | null> | null = null;
  return {
    has: (n) => taken.has(n),
    copyOf,
    enter(from, to, key) {
      current = index = null;
      const o = use ? old.at(from)?.node : undefined;
      if (!o || o.kind === "error" || keyOfNode(o) !== key) return;
      // (a root that is or was broken is built whole: how the parser recovers can change the reading of text far from the error, with no
      // error in it, a Go call `a.b(c)` as a conversion to the type `a.b`. The errors are read from the NEW tree: one before the first change
      // can be new, made by text after it)
      if (hasError(o) || hasDamage(env.table, tree, e.s, from, to)) return;
      current = copyOf(o);
    },
    inner(c) {
      if (!current || touches(...c.win) || errors.inDoubt(c.from, c.to))
        return null;
      index ??= indexOf(current);
      const n = index.get(placeKey(c.from, c.to, c.key));
      if (!n || hasError(n) || taken.has(n)) return null;
      if (levelOf(n) !== c.level) return null; // (the new tree puts it as deep as `c.level`)
      if (c.from !== n.from) shiftTree(n, c.from - n.from);
      taken.add(n);
      env.stats.nodesAnchored++;
      return n;
    },
  };
}
