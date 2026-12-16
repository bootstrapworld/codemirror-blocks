/*
 * The editor's tree state: the CodeMirror state field that holds the blocks of each state (`LState`), the incremental reparse that makes
 * the next one (`advance`), and the lookups of nodes, parents, slots and comments in the state the view holds.
 */
import { ChangeDesc, StateField, Transaction } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView } from "@codemirror/view";
import { Tree, TreeFragment } from "@lezer/common";
import type { Parser, SyntaxNode } from "@lezer/common";
import { walk } from "./doc";
import { IdMap } from "./persistent-index";
import {
  InnerCand,
  BlockTable,
  isDamage,
  LezerLanguage,
  keyOfNode,
  hasError,
  cloneTree,
} from "../language/lezer";
import { Renderer } from "../draw/render";
import { RootWidget } from "../draw/root-widget";
import { createComments } from "../editor/comments";
import { BlockNode, nextId, relativize } from "./node";
import type { RootRef, StartHolder } from "./node";
import { Starts } from "./persistent-starts";
import { Bail, compatible, reconcile, ReconcileEnv } from "./reconcile";
import type { BNode, Doc, Slot } from "./types";
import type { InternalOptions, LezerStats } from "../editor/internals";
import { allowStale, staleAllowed, staleStart, watchStale } from "./stale";

export interface LState {
  tree: Tree;
  fragments: readonly TreeFragment[];
  roots: BNode[];
  decos: DecorationSet;
  /** where the Lezer error nodes of the tree are, [from, to] (sorted by from) */
  errs: [number, number][];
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
const errorsOf = (
  table: BlockTable,
  tree: Tree,
  from = 0
): [number, number][] => {
  const out: [number, number][] = [];
  tree.iterate({
    from,
    enter: (n) => {
      if (isDamage(table, n)) out.push([n.from, n.to]);
    },
  });
  return out;
};

/**
 * Whether the text has anything that is not blank between the top-level nodes of `tree` (before the first, between two, after the last):
 * a tree with no error covers all of the text that is not blank, so something is then missing from it (a fault of an incremental parse)
 */
const lostText = (tree: Tree, text: string): boolean => {
  const c = tree.cursor();
  let at = 0;
  const gap = (to: number): boolean => to > at && /\S/.test(text.slice(at, to));
  if (c.firstChild()) {
    do {
      if (gap(c.from)) return true;
      at = Math.max(at, c.to);
    } while (c.nextSibling());
  }
  return gap(text.length);
};

/**
 * Whether the top-level nodes of `a` that end by `limit` are the top-level nodes of `b` at the same places (the same type, the same range):
 * the text before a change reads as it did, unless the incremental parse that made `b` went wrong
 */
const sameBefore = (a: Tree, b: Tree, limit: number): boolean => {
  const x = a.cursor();
  if (!x.firstChild()) return true;
  const y = b.cursor();
  if (!y.firstChild()) return x.to > limit;
  for (;;) {
    if (x.to > limit) return true;
    if (x.type !== y.type || x.from !== y.from || x.to !== y.to) return false;
    if (!x.nextSibling()) return true;
    if (!y.nextSibling()) return false;
  }
};

/**
 * Whether the top-level nodes of `b` that start after the change (`toB`) are those of `a` that started after it (`toA`), moved by the change
 * (`map`): the same types, the same ranges. The text after a change reads as it did unless the change reaches into it (an unclosed bracket,
 * a changed indentation: then a fresh parse says how) or the incremental parse that made `b` went wrong
 */
const sameAfter = (
  a: Tree,
  b: Tree,
  toA: number,
  toB: number,
  map: ChangeDesc
): boolean => {
  const x = a.cursor();
  const y = b.cursor();
  let hx = x.childAfter(toA);
  let hy = y.childAfter(toB);
  while (hx && x.from <= toA) hx = x.nextSibling();
  while (hy && y.from <= toB) hy = y.nextSibling();
  while (hx && hy) {
    if (
      x.type !== y.type ||
      y.from !== map.mapPos(x.from, 1) ||
      y.to !== map.mapPos(x.to, -1)
    )
      return false;
    hx = x.nextSibling();
    hy = y.nextSibling();
  }
  return !hx && !hy;
};

/**
 * Whether a node around an edit (the node at each end of it and the nodes that hold it, but not the top node) has a child outside its own
 * range: a tree that cannot be, which Lezer's incremental parse makes when it reuses a token that an edit inside a comment changed the
 * extent of (`null` with an unclosed `/* open` typed in it, then an edit in that comment: the comment holds the identifier before it). A
 * fresh parse of the same text has the comment inside the identifier, as the other places where one sits. The cost is the children of the
 * few nodes that hold the edit, not the document
 */
const malformedAround = (
  tree: Tree,
  changes: { fromB: number; toB: number }[]
): boolean => {
  for (const c of changes) {
    for (const [pos, side] of [
      [c.fromB, -1],
      [c.fromB, 1],
      [c.toB, -1],
      [c.toB, 1],
    ] as const) {
      for (let n = tree.resolveInner(pos, side); n.parent; n = n.parent) {
        for (let k = n.firstChild; k; k = k.nextSibling)
          if (k.from < n.from || k.to > n.to) return true;
      }
    }
  }
  return false;
};

/**
 * Whether the top-level nodes around a change (the one before it, and the one that holds its end or comes after it) are other than a fresh
 * parse of just that stretch of text makes of them (`parse`): the types and ranges of ALL the nodes that lie in it, nested ones too (when one statement holds the stretch, its top level is the same whatever Lezer did inside it). Lezer reuses a node that ends
 * before the change though what follows it reaches it: a `function f() ` with no body, then a long comment, then a `{...}` pasted after the
 * comment is the body of a fresh parse and a separate block in the incremental one (the node's lookahead does not see past the comment). The
 * cost is a parse of the two statements and what is between them (and of the change), not of the document
 */
const differsAround = (
  tree: Tree,
  text: string,
  changes: { fromB: number; toB: number }[],
  parse: (text: string) => Tree
): boolean => {
  for (const c of changes) {
    const x = tree.cursor();
    // (the node before the change, not the comments that come between it and the change)
    let from = c.fromB;
    if (x.childBefore(c.fromB)) {
      while (/comment/i.test(x.name) && x.prevSibling());
      from = x.from;
    }
    const y = tree.cursor();
    const to = y.childAfter(c.toB) ? y.to : text.length;
    if (to < from) continue;
    const w = parse(text.slice(from, to)).cursor();
    const z = tree.cursor();
    let hz = z.childAfter(from);
    while (hz && z.from < from) hz = z.nextSibling();
    // every node of the stretch, not only the top-level ones: a statement that holds the whole stretch (one huge `({...` with a long
    // comment in it) has the same top-level node however Lezer placed the comments and the nodes inside it
    let hw = w.firstChild();
    while (hw) {
      if (
        !hz ||
        z.type !== w.type ||
        z.from !== w.from + from ||
        z.to !== w.to + from
      )
        return true;
      hw = w.next();
      hz = z.next();
    }
    if (hz && z.from < to) return true;
  }
  return false;
};

/** a root of a state (a node with no parent that is no program and no made-up comment): its parent and slot are the state's program node and its slot, which `parentOf` / `slotOf` give */
export const isTop = (n: BNode): boolean =>
  !n.parent && n.id >= 0 && n.kind !== "program";
export const drawn = (n: BNode): boolean =>
  n.kind !== "error" &&
  !((n as BlockNode).t === (n as BlockNode).f && isTop(n));
export const widgetNode = (d: Decoration): BNode =>
  (d.spec.widget as RootWidget).node;
export const count = (n: BNode): number => {
  let c = 0;
  walk(n, () => c++);
  return c;
};
/** every node of `n` that is not inside an anchor (a node of `skip`), and the anchors met */
export function walkFresh(
  n: BNode,
  skip: Set<BNode>,
  f: (m: BNode) => void,
  met?: (a: BNode) => void
): void {
  f(n);
  for (const sl of n.slots)
    for (const c of sl.nodes) {
      if (skip.has(c)) met?.(c);
      else walkFresh(c, skip, f, met);
    }
}
/** set every node's parent and slot link right again (after a failed reconcile moved some of them into the old tree) */
export function relink(n: BNode): void {
  for (const sl of n.slots)
    for (const c of sl.nodes) {
      c.parent = n;
      c.slot = sl;
      relink(c);
    }
}
export function shiftTree(n: BNode, d: number): void {
  walk(n, (m) => {
    m.from += d;
    m.to += d;
    if (m.keywordTo !== undefined) m.keywordTo += d;
  });
}

/** what the tree state reads from the editor */
export interface TreeHost {
  options: InternalOptions;
  parser: Parser;
  table: BlockTable;
  language: LezerLanguage;
  renderer: Renderer;
  /** the text the editor was made with */
  text: string;
  /** the view, once there is one */
  view(): EditorView | undefined;
  /** focus a block that is drawn (`EditorInternals.focusDrawn`) */
  focusDrawn(n: BNode): void;
}

export function createTreeState(host: TreeHost) {
  const { options, parser, table, language, renderer, text } = host;
  let created: LState | null = null;
  const liveValue = (): LState => {
    const view = host.view();
    return view ? view.state.field(field) : (created as LState);
  };
  /**
   * Stage 2d. A node's position is its root's start, in THE STATE THE VIEW HOLDS (or the state `inState` puts forward, for a test that looks
   * at another), plus its offset in the root. The roots' starts are in the state (`LState.starts`), the root's place in `ranks`.
   */
  let forced: LState | null = null;
  let stamps = 0;
  const heldState = (): LState | null => {
    const view = host.view();
    return forced ?? (view ? view.state.field(field) : created);
  };
  /** > 0 while `advance` makes a state: no position of a published node may be read from the held state then (it reads by rank, in `v`) */
  let advancing = 0;
  const holder: StartHolder = {
    stamp: () => {
      if (advancing > 0)
        throw new Error(
          "a node's position was read from the held state while a state was being made (read it in the state that is being advanced)"
        );
      return heldState()?.stamp ?? -2;
    },
    where(ref: RootRef): number | undefined {
      const st = heldState();
      if (!st) return undefined;
      const at = st.ranks.get(ref.id);
      if (at === undefined || st.roots[at] !== ref.node) return undefined;
      return st.starts.startOf(at);
    },
    gone: staleStart,
  };
  /**
   * The text of the state the editor was made with, before it has a view. It is the document's own string (CodeMirror reads a line break
   * of CR LF as one LF), not the string that was passed in: the offsets of the nodes are those of the document.
   */
  let createdText: string | null = null;
  let docStr: { doc: unknown; str: string } | null = null;
  /** the text of the document (as one string, kept while the document is the same one) */
  const curText = (): string => {
    const view = host.view();
    if (!view) return createdText ?? text;
    const d = view.state.doc;
    if (!docStr || docStr.doc !== d) docStr = { doc: d, str: d.toString() };
    return docStr.str;
  };
  const {
    strayRemoval,
    ownerOf,
    commentsOf,
    commentOf,
    tailOf,
    groupOf,
    isAttached,
    hasStrays,
  } = createComments({
    table,
    parser,
    text: curText,
    parentOf: (n) => parentOfN(n),
    slotOf: (n) => slotOfN(n),
  });
  /** a block that can be collapsed: it has something inside, or it is a comment (collapsed it is only its emoji) */
  const foldable = (n: BNode): boolean => {
    if (n.kind === "program") return false;
    if (n.kind === "comment") return true;
    const shown = table.nodes[n.rowKey ?? ""]?.collapsedShows;
    if (!shown) return n.slots.length > 0;
    return n.slots.some((s) => s.name !== shown && s.nodes.length > 0);
  };
  renderer.foldable = foldable;
  renderer.attached = commentOf;
  renderer.isAttached = isAttached;
  renderer.mayHaveStrays = hasStrays;
  const stats: LezerStats = {
    edits: 0,
    freshParses: 0,
    reparses: 0,
    widgetsBuilt: 0,
    focusRestores: 0,
    rootsKept: 0,
    rootsRebuilt: 0,
    rootsReconciled: 0,
    nodesRebuilt: 0,
    nodesCompared: 0,
    nodesAnchored: 0,
    anchorBails: 0,
    maxRootNodes: 0,
    parseMs: 0,
    restMs: 0,
    indexSets: 0,
    indexDeletes: 0,
    indexLookups: 0,
    indexRootsBuilt: 0,
    indexRootInserts: 0,
    indexNodesVisited: 0,
    indexStatesBuilt: 0,
    indexStateInserts: 0,
  };
  const counters = stats as unknown as {
    ops: number;
    reparses: number;
    widgetsBuilt: number;
    focusRestores: number;
    indexRootInserts: number;
    indexNodesVisited: number;
    indexRootsBuilt: number;
    indexStateInserts: number;
    indexStatesBuilt: number;
    indexLookups: number;
  };
  /** the id every state's program node has (stage 2c: a state's program node is its own; this is only its id) */
  const programId = nextId();
  /**
   * The id index (see 'Stage 2b' in doc/experiments/cm6-immutable-tree.md). Each state holds `ids`: a persistent map from the id of a node to
   * the id of the ROOT that holds it, which an edit changes only for the roots it rebuilds or reconciles (a root that is copied to shift its
   * offsets keeps all its ids, so it changes nothing here). The node itself is found in that state's root, in a map of the root's own nodes that
   * is made when the root is first asked and kept with the root object (a copy makes its own, when it is asked). Its place in the state's `roots` is in `ranks`
   * (root id -> position), which changes only for the roots that move.
   */
  const rootMaps = new WeakMap<BNode, Map<number, BNode>>();
  /** a root with more nodes than this gets a map of its nodes (the first look-up that walks past this many makes it) */
  const WALK_LIMIT = 64;
  const nodeInRoot = (r: BNode, id: number): BNode | undefined => {
    let m = rootMaps.get(r);
    if (m) return m.get(id);
    // (most roots are a few nodes: they are searched, which costs less than a map made for each copy of the root)
    let found: BNode | undefined;
    let seen = 0;
    const look = (n: BNode): boolean => {
      if (n.id === id) {
        found = n;
        return true;
      }
      if (++seen > WALK_LIMIT) return true;
      for (const sl of n.slots)
        for (const c of sl.nodes) if (look(c)) return true;
      return false;
    };
    look(r);
    counters.indexNodesVisited += seen;
    if (seen <= WALK_LIMIT) return found;
    const into = (m = new Map<number, BNode>());
    walk(r, (n) => {
      into.set(n.id, n);
      counters.indexRootInserts++;
    });
    counters.indexRootsBuilt++;
    rootMaps.set(r, m);
    return m.get(id);
  };
  /** the roots of a state by id, as a fallback (made when asked: the ranks should always be right, so this is for a state that they are not) */
  const rootIndexes = new WeakMap<LState, Map<number, BNode>>();
  /** the root of the state `v` with this id: by its rank in the state's roots (checked: the fallback is a map of all the state's roots) */
  const rootOf = (v: LState, rid: number): BNode | undefined => {
    const at = v.ranks.get(rid);
    const r = at === undefined ? undefined : v.roots[at];
    if (r && r.id === rid) return r;
    let m = rootIndexes.get(v);
    if (!m) {
      const into = (m = new Map<number, BNode>());
      for (const x of v.roots) {
        into.set(x.id, x);
        counters.indexStateInserts++;
      }
      counters.indexStatesBuilt++;
      rootIndexes.set(v, m);
    }
    return m.get(rid);
  };
  /** the node of the state `v` with this id (null: it has none: an old state answers for its own nodes) */
  const lookup = (v: LState, id: number): BNode | null => {
    counters.indexLookups++;
    if (id === programId) return v.prog;
    const rid = v.ids.get(id);
    if (rid === undefined) return null; // (a gone id: no root is looked at)
    const r = rootOf(v, rid);
    return (r && nodeInRoot(r, id)) ?? null;
  };
  /** the part of `Map` that the editor's callers and tests use, for the live state, answered by `lookup` (it is no map of the nodes) */
  class IdView extends Map<number, BNode> {
    constructor(private readonly of: LState) {
      super();
    }
    override get(id: number): BNode | undefined {
      return lookup(this.of, id) ?? undefined;
    }
    override has(id: number): boolean {
      return lookup(this.of, id) !== null;
    }
    override get size(): number {
      return this.of.ids.size + 1; // (and the program)
    }
  }
  const doc: Doc = {
    language,
    get program(): BNode {
      return liveValue().prog;
    },
    get byId(): Map<number, BNode> {
      return new IdView(liveValue());
    },
  };
  /** the parent / slot of a node in the state the view holds (a root's are the state's program node and its one slot) */
  const parentOfN = (n: BNode): BNode | null =>
    n.parent ?? (isTop(n) ? liveValue().prog : null);
  const slotOfN = (n: BNode): Slot | null =>
    n.slot ?? (isTop(n) ? liveValue().prog.slots[0] : null);
  /** the program node of a state (stage 2c): a small node of its own, with the state's roots as its one slot and the text's length as its end */
  const mkProg = (roots: BNode[], len: number): BNode => {
    const p = new BlockNode(programId, "program");
    p.t = len;
    p.slots.push({ name: "roots", kind: "list", owner: p, nodes: roots });
    if (options.freezeTrees) {
      Object.freeze(p.slots[0]);
      Object.freeze(p.slots);
      Object.freeze(p);
    }
    return p;
  };
  /**
   * The node of the current tree that a node you hold stands for (the same id), or null if there is none now. A state's nodes are never
   * written to, so an edit that moves a block gives the new state a COPY of it: what a caller held across the edit is the old copy, with
   * the old offsets, and `current` finds the new one. A node of the current tree is its own answer.
   */
  const current = (n: BNode): BNode | null => {
    if (n.kind === "program") return liveValue().prog;
    const v = liveValue();
    let top = n;
    while (top.parent) top = top.parent;
    if (isTop(top)) {
      const now = rootOf(v, top.id);
      if (now === top) return n;
      if (now) {
        let found: BNode | null = null;
        const look = (x: BNode): void => {
          if (x.id === n.id) found = x;
          else
            for (const sl of x.slots)
              for (const c of sl.nodes) if (!found) look(c);
        };
        look(now);
        if (found) return found;
      }
    }
    // (a block can have moved to another root: an anchor of a root that was read again is part of the new one. The id index tells)
    return n.id >= 0 ? lookup(v, n.id) : null;
  };
  /** under `detectStale`: the editor's own code passes the nodes of the current state, never one it kept (the public methods give a page's nodes the current ones) */
  const notStale = (n: BNode, now: BNode | null): void => {
    if (now && now !== n && options.detectStale && !staleAllowed())
      throw new Error(
        `a stale node: ${n.kind}#${n.id} is not the node of the current state`
      );
  };
  /**
   * What an entry of the activity log says about the block it is about. A block that is in the tree is read from the current one; one that
   * is gone (a page's call with a node that an edit removed, which is then refused) is read as it was when it went.
   */
  const logTarget = (n: BNode): { kind: string; from: number; to: number } => {
    notStale(n, byId(n.id));
    return allowStale(() => ({ kind: n.kind, from: n.from, to: n.to }));
  };
  /** focus a block and give it back as it is after that: moving the focus can close an edit box, whose text is written (the block may be a new copy) */
  const focusFound = (found: BNode): BNode => {
    host.focusDrawn(found);
    return byId(found.id) ?? found;
  };
  /** the node of the current state with this id, null if there is none (a block that an edit took out of the tree) */
  const byId = (id: number): BNode | null => lookup(liveValue(), id);
  const decoFor = (n: BNode): Decoration =>
    Decoration.replace({ widget: new RootWidget(n, renderer, counters) });
  const freezeRoots = (roots: BNode[]): BNode[] => {
    if (!options.freezeTrees) return roots;
    const f = (n: BNode, root: BNode): void => {
      if (Object.isFrozen(n)) return; // (a root that two states share, and all that is in it, is frozen already)
      if (options.detectStale) watchStale(n, root);
      Object.freeze(n);
      for (const sl of n.slots) {
        for (const c of sl.nodes) f(c, root);
        Object.freeze(sl.nodes);
        Object.freeze(sl);
      }
      Object.freeze(n.slots);
    };
    for (const r of roots) f(r, r);
    return Object.freeze(roots) as BNode[];
  };

  const field = StateField.define<LState>({
    create(state) {
      const s = state.doc.toString();
      createdText = s;
      const tree = parser.parse(s);
      const roots = language.fromTree(tree, s);
      const starts = Starts.of(roots.map((r) => r.from));
      const decos = Decoration.set(
        roots.filter(drawn).map((r) => decoFor(r).range(r.from, r.to)),
        true
      );
      for (const r of roots) relativize(r, r.from, holder);
      const frozen = freezeRoots(roots);
      return (created = {
        prog: mkProg(frozen, s.length),
        starts,
        stamp: ++stamps,
        tree,
        fragments: TreeFragment.addTree(tree),
        roots: frozen,
        errs: errorsOf(table, tree),
        patches: null,
        ranks: IdMap.empty.batch((b) => {
          roots.forEach((r, i) => b.set(r.id, i));
          stats.indexSets += roots.length;
        }),
        ids: IdMap.empty.batch((b) => {
          for (const r of roots)
            walk(r, (n) => {
              b.set(n.id, r.id);
              stats.indexSets++;
            });
        }),
        decos,
      });
    },
    update(v, tr) {
      if (!tr.docChanged) return v;
      return advance(v, tr, tr.newDoc.toString());
    },
  });
  /**
   * The state after `tr`, a pure function of `v` and `tr` (`v` is not always the state the view holds: a test or a filter makes a state from
   * an old one). The old roots' positions are read from `v` by rank (`fromAt`, `oldFrom`); the new roots are in no state yet: they hold
   * absolute offsets until the end, where they are made relative to their starts. Nothing here reads the editor's held state.
   */
  function advance(v: LState, tr: Transaction, s: string): LState {
    advancing++;
    try {
      return advanceIn(v, tr, s);
    } finally {
      advancing--;
    }
  }
  function advanceIn(v: LState, tr: Transaction, s: string): LState {
    // (the positions of the OLD roots are read from `v` by their rank: nothing here depends on which state the view holds)
    const old = v.roots as BlockNode[];
    // (a start is a walk of the persistent sums, O(log n): the binary searches over the roots ask the same ones again and again)
    const startAt: number[] = new Array<number>(old.length);
    const sAt = (i: number): number =>
      startAt[i] ?? (startAt[i] = v.starts.startOf(i));
    const fromAt = (i: number): number => sAt(i) + old[i].f;
    const toAt = (i: number): number => sAt(i) + old[i].t;
    const rankV = (r: BNode): number => v.ranks.get(r.id) as number;
    const oldFrom = (r: BNode): number => fromAt(rankV(r));
    const oldTo = (r: BNode): number => toAt(rankV(r));
    {
      stats.reparses++;
      // The page is patched for what changed, but not here: a transaction that is made and dropped (a filter, a test) must leave the page
      // as it is. The patches are kept with the new state and made once the view has taken it (`patchPage`, a plugin).
      const ops: (() => void)[] = [];
      let progSlot: Slot | null = null;
      const cr: { fromA: number; toA: number; fromB: number; toB: number }[] =
        [];
      tr.changes.iterChangedRanges((fromA, toA, fromB, toB) =>
        cr.push({ fromA, toA, fromB, toB })
      );
      // (a small document is read from nothing, so the incremental parse's divergences cannot happen; its fresh tree still gives the fragments
      // for the edit that takes the document past the threshold, and with no fragments the guards below are skipped)
      const scratch = s.length < (options.freshParseBelow ?? 10_000);
      if (scratch) stats.freshParses++;
      let frags = scratch ? [] : TreeFragment.applyChanges(v.fragments, cr);
      const tp = performance.now();
      let tree = parser.parse(s, frags);
      // (a tree that had an error and now has none: Lezer's incremental parse can keep the structure that the recovery gave to the text after
      // the error, and the text that is now right reads differently from a fresh parse (a Python body that goes on past its dedent). It is
      // read again from nothing: one parse, only in the edit that mends the text)
      if (!scratch && v.errs.length) {
        let bad = false;
        tree.iterate({
          enter: (n) => {
            if (isDamage(table, n)) bad = true;
            return !bad;
          },
        });
        if (!bad) {
          frags = [];
          tree = parser.parse(s);
        }
      }
      // (Lezer's incremental parse can also lose blocks: after an edit inside a long comment that follows other statements, the tree has the
      // comment and what is after it, and nothing of the statements before it, though there is no error. Text that no top-level node covers
      // is the sign; the cost of being wrong is one more parse)
      if (frags.length && lostText(tree, s)) {
        frags = [];
        tree = parser.parse(s);
      }
      // (and it can read statements BEFORE the change differently, with no error: a Python body that goes on over the statements after it
      // when an edit at the end of the document is undone. The top-level nodes that end before the roots next to the change are what they
      // were, or the parse is read again from nothing: one more parse, the same as when the text is lost)
      if (frags.length && cr.length) {
        let first = Infinity;
        for (const c of cr) first = Math.min(first, c.fromA);
        let lo = 0;
        let hi = v.roots.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (toAt(m) >= first) hi = m;
          else lo = m + 1;
        }
        if (lo > 1 && !sameBefore(v.tree, tree, fromAt(lo - 1))) {
          frags = [];
          tree = parser.parse(s);
        }
      }
      // (and the statements AFTER the change: Lezer can reuse one of them with a body that it keeps from before, over what is now there,
      // after an edit far above it. The top-level nodes after the change are those of the old tree moved by it, or the parse is read again
      // from nothing: the same cost, and a real change of what follows (an unclosed bracket) is read the same way)
      if (frags.length && cr.length) {
        const last = cr[cr.length - 1];
        if (!sameAfter(v.tree, tree, last.toA, last.toB, tr.changes.desc)) {
          frags = [];
          tree = parser.parse(s);
        }
      }
      // (and a node around the change can come out malformed: a child that is not inside it, after an edit inside a comment. One more
      // parse, only for a tree that cannot be right)
      if (frags.length && cr.length && malformedAround(tree, cr)) {
        frags = [];
        tree = parser.parse(s);
      }
      // (and the nodes around the change read as a fresh parse of that stretch alone reads them: one parse of the two nodes and what is
      // between them, and of the whole text only when they differ)
      if (
        frags.length &&
        cr.length &&
        differsAround(tree, s, cr, (t) => parser.parse(t))
      ) {
        frags = [];
        tree = parser.parse(s);
      }
      const tq = performance.now();
      stats.parseMs += tq - tp;

      // Old roots, where they now are. A root is only kept if no change is in it or in its
      // neighbours: error recovery and the layout rules (Python's indentation, JS's automatic
      // semicolons) let text after a root, or before it, change what is inside it.
      const rs = v.roots;
      const affected = new Set<number>();
      for (const c of cr) {
        let lo = 0;
        let hi = rs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (toAt(m) >= c.fromA) hi = m;
          else lo = m + 1;
        }
        const first = lo;
        lo = 0;
        hi = rs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (fromAt(m) > c.toA) hi = m;
          else lo = m + 1;
        }
        const last = lo - 1;
        for (
          let k = Math.max(0, first - 1);
          k <= Math.min(rs.length - 1, last + 1);
          k++
        )
          affected.add(k);
      }
      // The old root at a new position, looked up when asked (not for all of them: that was a pass over every root of the document, with two
      // mapPos each, for each edit). The new position is mapped back, the root found by binary search, and the answer checked the other way round.
      type Old = {
        node: BNode;
        to: number;
        touched: boolean;
        from0: number;
        to0: number;
      };
      const inv = tr.changes.desc.invertedDesc;
      const found = new Map<number, Old | undefined>();
      const old = {
        get(nf: number): Old | undefined {
          if (found.has(nf)) return found.get(nf);
          const p = inv.mapPos(nf, 1);
          let lo = 0;
          let hi = rs.length;
          while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (fromAt(m) >= p) hi = m;
            else lo = m + 1;
          }
          let o: Old | undefined;
          const r = rs[lo];
          if (r && fromAt(lo) === p) {
            const from = tr.changes.mapPos(fromAt(lo), 1);
            const to = tr.changes.mapPos(toAt(lo), -1);
            if (from === nf && to > from)
              o = {
                node: r,
                to,
                touched: affected.has(lo),
                from0: fromAt(lo),
                to0: toAt(lo),
              };
          }
          found.set(nf, o);
          return o;
        },
      };
      // Context: a change can alter how UNCHANGED text after it reads without touching it (an unclosed
      // bracket makes the newlines after it mean nothing; a dedent moves a line out of a body). That
      // always changes the error nodes after the change (found by the fuzzer on a larger program). So: if
      // the error nodes beyond the last root the change touched are not the old ones (moved by the
      // change), no root between the first change and the last error node is kept without being compared.
      // A document that has errors but whose errors the change leaves alone keeps its fast path.
      let firstChange = s.length;
      let firstChangeA = s.length;
      for (const c of cr) {
        firstChange = Math.min(firstChange, c.fromB);
        firstChangeA = Math.min(firstChangeA, c.fromA);
      }
      // A document with no Lezer error before the change: the errors of the new tree are found in the roots that are built again (the others are
      // the old ones, which had none), instead of walking the whole tree after the change; a change that makes errors in roots it does not touch
      // is not seen by this (the slow path below sees it; the fuzzers compare with a fresh parse).
      let lastError = -1;
      let lastAffected = -1;
      affected.forEach((k) => (lastAffected = Math.max(lastAffected, k)));
      // (an error that the change makes in the roots it touches can make the parser read the text after them differently, with no change
      // there: zero-width error nodes where it recovers. The touched part of the new tree is looked at, which is small; no error in it, and
      // none before: the rest is the old text read the same)
      const touchedErr = (): boolean => {
        let lo = firstChange;
        let hi = 0;
        for (const c of cr) hi = Math.max(hi, c.toB);
        for (const k of affected) {
          lo = Math.min(lo, tr.changes.mapPos(fromAt(k), 1));
          hi = Math.max(hi, tr.changes.mapPos(toAt(k), -1));
        }
        // (the top-level node of the new tree that ends the touched part can be longer than the roots that were: an unclosed `(` makes the
        // parser read on over the roots after it, to where it recovers, with a zero-width error at the start of the next statement. The
        // touched part goes to the end of that node, and to the start of the one after it)
        let end: SyntaxNode | null = tree.resolve(hi, -1);
        while (end && end.parent && end.parent.parent) end = end.parent;
        if (end && end.parent) {
          hi = Math.max(hi, end.to);
          const next = end.nextSibling;
          if (next) hi = Math.max(hi, next.from);
        }
        let found = false;
        // (one more at each end: a recovery node of no width at the end of the touched part, `(` + a comment + the recovery, is not inside it)
        tree.iterate({
          from: Math.max(0, lo - 1),
          to: hi + 1,
          enter: (n) => {
            if (isDamage(table, n)) found = true;
            return !found;
          },
        });
        return found;
      };
      const noErrs =
        options.fastErrors !== false && v.errs.length === 0 && !touchedErr();
      let errs: [number, number][] = [];
      if (!noErrs) {
        const merged = new Map<string, [number, number]>();
        // (all of the new tree's: an incremental parse can make an error before the first change, made by the text after it, in a root that no
        // change touches; that root is then not kept)
        for (const e of errorsOf(table, tree)) merged.set(e[0] + ":" + e[1], e);
        errs = [...merged.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        const oldB = lastAffected >= 0 ? toAt(lastAffected) : firstChangeA;
        const newB = tr.changes.mapPos(oldB, 1);
        const oldBeyond = v.errs
          .filter((e) => e[0] >= oldB)
          .map((e) => [
            tr.changes.mapPos(e[0], 1),
            tr.changes.mapPos(e[1], -1),
          ]);
        const newBeyond = errs.filter((e) => e[0] >= newB);
        const sameErrors =
          oldBeyond.length === newBeyond.length &&
          oldBeyond.every(
            (e, i) => e[0] === newBeyond[i][0] && e[1] === newBeyond[i][1]
          );
        // (the roots between two touched ones, which a change in the first can make read differently: their errors, old and new)
        let sameInside = true;
        for (let k = 0; k < rs.length && sameInside; k++) {
          if (affected.has(k) || toAt(k) < firstChangeA || k > lastAffected)
            continue;
          const a0 = tr.changes.mapPos(fromAt(k), 1);
          const b0 = tr.changes.mapPos(toAt(k), -1);
          const was = v.errs
            .filter((e) => e[0] >= fromAt(k) && e[1] <= toAt(k))
            .map((e) => [
              tr.changes.mapPos(e[0], 1),
              tr.changes.mapPos(e[1], -1),
            ]);
          const now = errs.filter((e) => e[0] >= a0 && e[1] <= b0);
          sameInside =
            was.length === now.length &&
            was.every((e, i) => e[0] === now[i][0] && e[1] === now[i][1]);
        }
        // (an error in the touched part, old or new, even where the same ones are left beyond it: how the parser recovers can be read another way
        // in the roots after it with no error of theirs moved, `[]` as an array or as a pattern)
        const nearError =
          errs.some((e) => e[0] <= newB && e[1] >= firstChange) ||
          v.errs.some((e) => e[0] <= oldB && e[1] >= firstChangeA);
        lastError =
          sameErrors && sameInside && !nearError
            ? -1
            : errs.reduce((m, e) => Math.max(m, e[1]), -1);
        // (the text is mended: a broken text can make the parser read a statement anywhere in it another way with no error inside it, a Rust
        // `if x {}` as the struct value `x {}`, so no old root is kept without being read again)
        if (v.errs.length && !errs.length) {
          firstChange = 0;
          lastError = s.length;
        } else if (
          // (mended in part: one of the old errors is gone while others stay, so the same can happen to the text after the change)
          v.errs.some(
            (e) =>
              !merged.has(
                tr.changes.mapPos(e[0], 1) + ":" + tr.changes.mapPos(e[1], -1)
              )
          )
        )
          lastError = s.length;
      }
      // an error of the new tree in an old root before the first change: the old node cannot be kept, it is not what the tree gives
      const errBefore = (from: number, to: number): boolean => {
        if (noErrs || to >= firstChange) return false;
        let lo = 0;
        let hi = errs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (errs[m][0] < from) lo = m + 1;
          else hi = m;
        }
        return (
          (lo < errs.length && errs[lo][0] <= to) ||
          (lo > 0 && errs[lo - 1][1] >= from)
        );
      };
      const kept = new Set<BNode>();
      // Anchors: inside a touched root that holds a change, a block that no change is near (nor its neighbours), with no Lezer error in it, and
      // that is in the old tree at the same place (mapped through the change) with the same table row, is NOT built again: the old node is
      // taken as it is (its subtree moved by the change). Only the rest of the root is built and laid over the old root.
      const anchored = new Set<BNode>();
      const useAnchors =
        options.reconcile !== false &&
        options.anchors !== false &&
        cr.length <= 8;
      const touches = (a: number, b: number): boolean =>
        cr.some((c) => c.fromB <= b && c.toB >= a);
      // the Lezer error nodes in the root being built, read from the NEW tree (the editor's list of errors only has the new ones from the
      // first change on: an error before it can be new, made by text after it)
      let rootErrs: [number, number][] = [];
      let errEnd: number[] = [];
      const errorIn = (a: number, b: number): boolean => {
        let lo = 0;
        let hi = rootErrs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (rootErrs[m][0] <= b) lo = m + 1;
          else hi = m;
        }
        for (let j = lo - 1; j >= 0 && errEnd[j] >= a; j--)
          if (rootErrs[j][1] >= a) return true;
        return false;
      };
      // The old root that a touched root is laid over is COPIED (the old state is never written to): the copy is what the anchors are taken
      // from and what `reconcile` changes, and what the new state holds.
      const copies = new Map<BNode, BNode>();
      const copyOf = (o: BNode): BNode => {
        let c = copies.get(o);
        if (!c) copies.set(o, (c = cloneTree(o, null, null, oldFrom(o))));
        return c;
      };
      let cur: { o: BNode; idx: Map<string, BNode | null> | null } | null =
        null;
      const indexOf = (o: BNode): Map<string, BNode | null> => {
        const idx = new Map<string, BNode | null>();
        const visit = (n: BNode): void => {
          for (const sl of n.slots)
            for (const c of sl.nodes) {
              const k = keyOfNode(c);
              if (k !== undefined && c.kind !== "error") {
                const id = `${tr.changes.mapPos(c.from, 1)}:${tr.changes.mapPos(c.to, -1)}:${k}`;
                idx.set(id, idx.has(id) ? null : c);
              }
              visit(c);
            }
        };
        visit(o);
        return idx;
      };
      const enter = (from: number, to: number, key: string): void => {
        cur = null;
        if (!useAnchors) return;
        const o = old.get(from);
        if (!o || o.node.kind === "error" || keyOfNode(o.node) !== key) return;
        cur = { o: copyOf(o.node), idx: null };
        rootErrs = [];
        tree.iterate({
          from,
          to,
          enter: (n) => {
            if (isDamage(table, n)) rootErrs.push([n.from, n.to]);
          },
        });
        rootErrs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        errEnd = [];
        rootErrs.forEach(
          (e, i) => (errEnd[i] = Math.max(e[1], errEnd[i - 1] ?? -1))
        );
        // (a root that is or was broken is built whole: how the parser recovers can change the reading of text far from the error, with no
        // error in it, a Go call `a.b(c)` as a conversion to the type `a.b`)
        if (rootErrs.length || hasError(o.node)) cur = null;
      };
      const inner = (c: InnerCand): BNode | null => {
        if (
          !cur ||
          touches(c.win[0], c.win[1]) ||
          (lastError >= 0 && c.to >= firstChange && c.from <= lastError) ||
          errorIn(c.from, c.to)
        )
          return null;
        const k = (cur.idx ??= indexOf(cur.o)).get(
          `${c.from}:${c.to}:${c.key}`
        );
        if (!k || hasError(k) || anchored.has(k)) return null;
        let lv = 0; // (the old level: the new tree puts it as deep as `c.level`)
        for (
          let p: BNode | null = k;
          p && p.kind !== "program";
          p = parentOfN(p)
        )
          lv++;
        if (lv !== c.level) return null;
        const d = c.from - k.from;
        if (d !== 0) shiftTree(k, d);
        anchored.add(k);
        stats.nodesAnchored++;
        return k;
      };
      const roots = language.fromTree(
        tree,
        s,
        (from, to, key) => {
          const o = old.get(from);
          if (
            !o ||
            o.touched ||
            (lastError >= 0 && to >= firstChange && from <= lastError) ||
            errBefore(from, to) ||
            o.to !== to ||
            keyOfNode(o.node) !== key ||
            hasError(o.node)
          )
            return null;
          kept.add(o.node);
          return o.node;
        },
        enter,
        inner,
        options.skipRoots === false || errs.length > 0
          ? undefined
          : (from, to) => {
              const o = old.get(from);
              if (
                !o ||
                o.touched ||
                (lastError >= 0 && to >= firstChange && from <= lastError) ||
                errBefore(from, to) ||
                o.to !== to ||
                o.node.kind === "error" ||
                hasError(o.node)
              )
                return null;
              kept.add(o.node);
              return o.node;
            }
      );
      if (noErrs)
        for (const r of roots)
          if (!kept.has(r))
            tree.iterate({
              from: r.from,
              to: r.to,
              enter: (n) => {
                if (isDamage(table, n)) errs.push([n.from, n.to]);
              },
            });
      // touched roots: the old nodes are kept as far as they are the same (reconcile.ts)
      const env: ReconcileEnv = {
        anchored: (n) => anchored.has(n),
        // (the patch reads the list as it was when the change was made: the later changes of the same list are made after it)
        apply: (c) => {
          const slot = c.slot;
          const as: Slot = { ...slot, nodes: slot.nodes.slice() };
          ops.push(() => renderer.apply({ ...c, slot: as }));
        },
        refresh: (n) => ops.push(() => renderer.refresh(n)),
        added: (n) =>
          walkFresh(
            n,
            anchored,
            () => {
              stats.nodesRebuilt++;
            },
            () => {
              throw new Bail(); // an anchor inside a node that is new here: it cannot also be where it was
            }
          ),
        removed: (n) => {
          let hit = false;
          walk(n, (m) => {
            if (anchored.has(m)) hit = true;
          });
          if (hit) {
            ops.push(() => renderer.forget(n));
            throw new Bail(); // an anchor inside a node that leaves
          }
        },
      };
      const reconciled = new Map<
        BNode,
        { from0: number; to0: number; node: BNode }
      >();
      /** old roots dropped after a failed reconcile: their own positions were overwritten, these are where they were */
      const bailed = new Map<BNode, { from0: number; to0: number }>();
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (kept.has(r)) continue;
        const o = old.get(r.from);
        if (
          options.reconcile === false ||
          !o ||
          reconciled.has(o.node) ||
          o.node.kind === "error" ||
          r.kind === "error" ||
          !compatible(o.node, r)
        )
          continue;
        let fresh = 0;
        walkFresh(r, anchored, () => fresh++);
        stats.nodesCompared += fresh;
        const target = copyOf(o.node);
        const mark = ops.length;
        try {
          reconcile(target, r, env);
        } catch (e) {
          if (!(e instanceof Bail)) throw e;
          // an anchor could not be placed: the old root is dropped, the new one (anchors and all) is used as it is
          stats.anchorBails++;
          relink(r);
          // (the patches made so far were for the copy, which is dropped with the old root: the root's elements go with it, below)
          ops.length = mark;
          bailed.set(o.node, { from0: o.from0, to0: o.to0 });
          continue;
        }
        reconciled.set(o.node, { from0: o.from0, to0: o.to0, node: target });
        roots[i] = target;
        stats.rootsReconciled++;
      }
      const dropped = v.roots.filter((r) => !kept.has(r) && !reconciled.has(r));
      for (const r of dropped) ops.push(() => renderer.forget(r));
      const fresh: BNode[] = [];
      const placed = new Set(Array.from(reconciled.values(), (x) => x.node));
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (kept.has(r)) {
          // (a kept root is SHARED, whether it is before the change or after it: its offsets are relative to its start, which the new state's
          // `starts` has)
          stats.rootsKept++;
        } else if (!placed.has(r)) {
          fresh.push(r);
          const c = count(r);
          stats.rootsRebuilt++;
          stats.nodesRebuilt += c;
          if (c > stats.maxRootNodes) stats.maxRootNodes = c;
        }
      }
      if (dropped.length || fresh.length)
        ops.push(() => renderer.renumberSlot(progSlot as Slot));

      let decos = v.decos.map(tr.changes);
      // (the widgets are looked up by the id of their root: a root that was copied is the same block)
      const drop = new Set(dropped.filter(drawn).map((r) => r.id));
      const add = fresh
        .filter(drawn)
        .map((r) => decoFor(r).range(r.from, r.to));
      let lo = Infinity;
      let hi = -Infinity;
      for (const r of dropped) {
        if (!drop.has(r.id)) continue;
        const b = bailed.get(r);
        lo = Math.min(lo, tr.changes.mapPos(b ? b.from0 : oldFrom(r), -1));
        hi = Math.max(hi, tr.changes.mapPos(b ? b.to0 : oldTo(r), 1));
      }
      // a reconciled root keeps its widget, unless its range is no longer what the mapped decoration has
      for (const p of reconciled.values()) {
        const r = p.node;
        // (two or more separate changes inside one widget: CodeMirror's tiles for the lines after it come out the wrong length, so the
        // widget is set again then: a block moved into a block that is next to it, and the lines after them were not drawn)
        let inside = 0;
        tr.changes.iterChangedRanges((a, b) => {
          if (a >= p.from0 && b <= p.to0) inside++;
        });
        if (
          !drawn(r) ||
          (inside < 2 &&
            tr.changes.mapPos(p.from0, 1) === r.from &&
            tr.changes.mapPos(p.to0, -1) === r.to)
        )
          continue;
        drop.add(r.id);
        add.push(decoFor(r).range(r.from, r.to));
        lo = Math.min(lo, tr.changes.mapPos(p.from0, -1));
        hi = Math.max(hi, tr.changes.mapPos(p.to0, 1), r.to);
      }
      if (drop.size || add.length) {
        decos = decos.update({
          add,
          sort: true,
          filter: drop.size
            ? (_f, _t, d) => !drop.has(widgetNode(d).id)
            : undefined,
          filterFrom: drop.size ? lo : undefined,
          filterTo: drop.size ? hi : undefined,
        });
      }
      // The id index: the ids of the old roots that are gone or were read again come out (those that still point at them), the ids of the new
      // and read-again roots go in. A root that was kept or only copied keeps all its ids and costs nothing here.
      const ids = v.ids.batch((b) => {
        const out = (r: BNode): void =>
          walk(r, (n) => {
            if (b.get(n.id) === r.id) {
              b.delete(n.id);
              stats.indexDeletes++;
            }
          });
        for (const r of dropped) out(r);
        for (const r of reconciled.keys()) out(r);
        const into = (r: BNode): void =>
          walk(r, (n) => {
            b.set(n.id, r.id);
            stats.indexSets++;
          });
        for (const r of fresh) into(r);
        for (const r of placed) into(r);
      });
      // where each root is: only the roots that are not where they were (after an edit inside a root: none; after a root was added or
      // removed: those after it)
      const gone = new Set(dropped.map((r) => r.id));
      const ranks = v.ranks.batch((b) => {
        for (const id of gone) b.delete(id);
        for (let i = 0; i < roots.length; i++)
          if (v.roots[i]?.id !== roots[i].id || gone.has(roots[i].id)) {
            b.set(roots[i].id, i);
            stats.indexSets++;
          }
      });
      // Where the roots start. The roots that are the same objects at the same places at the start and at the end of the list keep their entries;
      // what is between (and the first root of the end, whose distance from the one before it changed) is worked out and spliced in. A kept root's
      // new start is its old one mapped through the change (read in the state the view still holds: the old one); any other root is still in
      // absolute offsets here, and is made relative below.
      const old0 = v.roots;
      const lim = Math.min(old0.length, roots.length);
      let pre = 0;
      while (pre < lim && old0[pre] === roots[pre]) pre++;
      let suf = 0;
      while (
        suf < lim - pre &&
        old0[old0.length - 1 - suf] === roots[roots.length - 1 - suf]
      )
        suf++;
      const newEnd = roots.length - suf + (suf > 0 ? 1 : 0);
      const oldEnd = old0.length - suf + (suf > 0 ? 1 : 0);
      const advs: number[] = [];
      let prevStart = pre > 0 ? v.starts.startOf(pre - 1) : 0;
      for (let i = pre; i < newEnd; i++) {
        const r = roots[i];
        const st = kept.has(r) ? tr.changes.mapPos(oldFrom(r), 1) : r.from;
        advs.push(st - prevStart);
        prevStart = st;
      }
      const starts = v.starts.splice(pre, oldEnd - pre, advs);
      for (const r of fresh) relativize(r, r.from, holder);
      for (const r of placed) relativize(r, r.from, holder);
      stats.restMs += performance.now() - tq;
      const frozen = freezeRoots(roots);
      const prog = mkProg(frozen, s.length);
      progSlot = prog.slots[0];
      return {
        prog,
        starts,
        stamp: ++stamps,
        ranks,
        ids,
        tree,
        fragments: TreeFragment.addTree(tree, frags),
        roots: frozen,
        decos,
        errs,
        patches: ops.length ? { ops, prev: v.patches } : v.patches,
      };
    }
  }
  /** the patches that are already made, and what the plugin does with the ones that are not */
  return {
    field,
    stats,
    holder,
    programId,
    doc,
    liveValue,
    curText,
    byId,
    lookup,
    current,
    parentOfN,
    slotOfN,
    logTarget,
    focusFound,
    foldable,
    commentOf,
    commentsOf,
    groupOf,
    isAttached,
    ownerOf,
    strayRemoval,
    tailOf,
    notStale,
    /** a test's state in place of the view's (`inState`): the one before is given back */
    setForced(v: LState | null): LState | null {
      const was = forced;
      forced = v;
      return was;
    },
    /** the editor has a view: the state it was made with is let go */
    releaseCreated(): void {
      created = null;
      createdText = null;
    },
  };
}
