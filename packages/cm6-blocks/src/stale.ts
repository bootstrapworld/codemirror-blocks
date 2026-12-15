/*
 * The stale-read detector (option `detectStale`): a node of a root that a later state has replaced is in no live tree, and a read of its
 * parent or its position throws, so that code that kept a node across an edit is found.
 */
import type { RootRef } from "./node";
import type { BNode } from "./types";

/** the roots that a later state of an editor has replaced (they are in no live tree; every node in one is superseded with it) */
const superseded = new WeakSet<BNode>();
let allowing = 0;
/** the reads of a superseded node that were made (and thrown), for a test or a soak that wants to see them all */
export const staleReads: string[] = [];
/** run `fn` with the detector off: a test that looks at an old state on purpose, or code that is about old nodes (`ed.latest`) */
export function allowStale<T>(fn: () => T): T {
  allowing++;
  try {
    return fn();
  } finally {
    allowing--;
  }
}
/** `parent` of a node becomes an accessor that says when its root has been superseded and the node is read (the value is kept in the closure); `from`, `to` and `keywordTo` say it through the root's start (`gone` of the editor's `StartHolder`) */
export function watchStale(n: BNode, root: BNode): void {
  const v = n.parent;
  Object.defineProperty(n, "parent", {
    get(): unknown {
      if (allowing === 0 && superseded.has(root)) {
        const msg = `a stale read: ${n.kind}#${n.id}.parent (a node of a state that a later state has replaced)`;
        staleReads.push(msg + "\n" + (new Error().stack ?? ""));
        throw new Error(msg);
      }
      return v;
    },
    set(): void {
      throw new TypeError(`${n.kind}#${n.id}.parent is frozen`);
    },
    enumerable: true,
    configurable: false,
  });
}
/** a read of the position of a node of a root that a later state has replaced (see `StartHolder.gone`) */
export function staleStart(ref: RootRef): void {
  if (allowing === 0 && superseded.has(ref.node)) {
    const msg = `a stale read: ${ref.node.kind}#${ref.node.id}.from/to (a node of a state that a later state has replaced)`;
    staleReads.push(msg + "\n" + (new Error().stack ?? ""));
    throw new Error(msg);
  }
}
/** after the view has taken a state: the roots of the state before that the new one does not hold are superseded (a mark on the root, not on each node in it: an edit near the start drops every root) */
export function supersede(
  before: readonly BNode[],
  after: readonly BNode[]
): void {
  const keep = new Set(after);
  for (const r of before) if (!keep.has(r)) superseded.add(r);
}
/** is the detector off just now (inside `allowStale`)? */
export const staleAllowed = (): boolean => allowing > 0;
