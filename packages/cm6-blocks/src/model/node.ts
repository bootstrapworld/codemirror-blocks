// The nodes of the tree: their one shape, and making them (the test reader of spec/support/wescheme makes them the same way).
import type { BNode, Slot } from "./types";

let idCounter = 0;
/** A fresh node id. */
export function nextId(): number {
  return ++idCounter;
}

/**
 * Stage 2d (doc/experiments/cm6-immutable-tree.md): where a ROOT of a published state starts is not in its nodes. A node of a published root
 * holds its offsets relative to the start of its root; the root's start is in the state (`Starts`), and `from` / `to` / `keywordTo` of the
 * node add it, in THE STATE THE VIEW HOLDS. A node that is not part of a published root (one being built, a private copy that a reconcile
 * works on, a made-up comment) holds ABSOLUTE offsets and has no `ro`.
 */
export interface RootRef {
  readonly id: number;
  /** the root this is the reference of (a copy of a root has a reference of its own) */
  readonly node: BNode;
  readonly h: StartHolder;
  /** the stamp of the state `v` was read for, and the start read then (also the last known start of a root that the held state no longer has) */
  at: number;
  v: number;
}
export interface StartHolder {
  /** the stamp of the state the view holds (or of the one a test has put forward with `inState`) */
  stamp(): number;
  /** where the root `ref` starts in that state; undefined when the state does not hold this root (then `v` stays, the last known start) */
  where(ref: RootRef): number | undefined;
  /** called when `ref` is not in the held state and its start is asked: the stale-read detector throws here */
  gone(ref: RootRef): void;
}

function startOf(ref: RootRef): number {
  const s = ref.h.stamp();
  if (ref.at === s) return ref.v;
  const w = ref.h.where(ref);
  if (w === undefined) {
    ref.h.gone(ref);
    return ref.v;
  }
  ref.at = s;
  return (ref.v = w);
}

/** the top-level block a block is in (itself, for a root) */
export function rootOf(n: BNode): BNode {
  let r = n;
  while (r.parent) r = r.parent;
  return r;
}

/**
 * The one shape of a node. `from`, `to` and `keywordTo` are accessors over `f`, `t`, `kt`: absolute while `ro` is null, relative to the
 * start of the root `ro` otherwise. Every other field is a plain field.
 */
export class BlockNode implements BNode {
  kind: string;
  f = 0;
  t = 0;
  kt: number | undefined = undefined;
  ro: RootRef | null = null;
  parent: BNode | null = null;
  slot: Slot | null = null;
  slots: Slot[] = [];
  value: string | undefined = undefined;
  dataType: string | undefined = undefined;
  modifier: string | undefined = undefined;
  tail: string | undefined = undefined;
  keyword: string | undefined = undefined;
  brackets: "()" | "[]" | undefined = undefined;
  src: string | undefined = undefined;
  rowKey: string | undefined = undefined;
  errored: boolean | undefined = undefined;
  constructor(
    readonly id: number,
    kind: string
  ) {
    this.kind = kind;
  }
  get from(): number {
    const r = this.ro;
    return r === null ? this.f : this.f + startOf(r);
  }
  set from(v: number) {
    const r = this.ro;
    this.f = r === null ? v : v - startOf(r);
  }
  get to(): number {
    const r = this.ro;
    return r === null ? this.t : this.t + startOf(r);
  }
  set to(v: number) {
    const r = this.ro;
    this.t = r === null ? v : v - startOf(r);
  }
  get keywordTo(): number | undefined {
    const k = this.kt;
    if (k === undefined) return undefined;
    const r = this.ro;
    return r === null ? k : k + startOf(r);
  }
  set keywordTo(v: number | undefined) {
    const r = this.ro;
    this.kt = v === undefined || r === null ? v : v - startOf(r);
  }
}

/** A node with the given slots (`[name, kind]`), no children yet. from/to are 0 until placed. */
export function makeNode(
  kind: string,
  slots: [string, "one" | "list"][] = [],
  extra: Partial<BNode> = {}
): BNode {
  const node = new BlockNode(nextId(), kind);
  Object.assign(node, extra);
  for (const [name, k] of slots) {
    node.slots.push({ name, kind: k, owner: node, nodes: [] });
  }
  return node;
}

/**
 * Publish a tree of ABSOLUTE nodes as a root: every node's offsets become relative to `start` (the root's start in the state it is
 * published for) and point at `ref`. `ref.v` is that start; the state that holds the root answers later ones.
 */
export function relativize(root: BNode, start: number, h: StartHolder): void {
  const ref: RootRef = { id: root.id, node: root, h, at: -1, v: start };
  const go = (n: BlockNode): void => {
    n.f -= start;
    n.t -= start;
    if (n.kt !== undefined) n.kt -= start;
    n.ro = ref;
    for (const sl of n.slots) for (const c of sl.nodes) go(c as BlockNode);
  };
  go(root as BlockNode);
}

/** a root of a state (a node with no parent that is no program and no made-up comment): its parent and slot are the state's program node and its slot, which `parentOf` / `slotOf` give */
export const isTop = (n: BNode): boolean =>
  !n.parent && n.id >= 0 && n.kind !== "program";
/** is this block drawn (it is not an error, and not a root with nothing in it)? */
export const drawn = (n: BNode): boolean =>
  n.kind !== "error" &&
  !((n as BlockNode).t === (n as BlockNode).f && isTop(n));
