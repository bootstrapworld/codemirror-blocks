/*
 * The editor's tree state: the CodeMirror state field that holds the blocks of each state (`LState`), the incremental reparse that makes
 * the next one (`advance`), and the lookups of nodes, parents, slots and comments in the state the view holds.
 */
import { StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { TreeFragment } from "@lezer/common";
import type { Parser } from "@lezer/common";
import { createAnchors } from "./anchors";
import { walk } from "./doc";
import { editOf, oldRootsOf } from "./edit";
import { checkErrors, errorsOf } from "./edit-errors";
import { IdMap } from "./persistent-index";
import {
  BlockTable,
  LezerLanguage,
  keyOfNode,
  hasError,
} from "../language/lezer";
import { Renderer } from "../draw/render";
import { RootWidget } from "../draw/root-widget";
import { createComments } from "../editor/comments";
import { BlockNode, nextId, relativize } from "./node";
import type { RootRef, StartHolder } from "./node";
import { parseEdit } from "./parse-edit";
import type { ParseEnv } from "./parse-edit";
import { Starts } from "./persistent-starts";
import { Bail, compatible, reconcile, ReconcileEnv } from "./reconcile";
import type { LState } from "./state";
import type { BNode, Doc, Slot } from "./types";
import type { InternalOptions, LezerStats } from "../editor/internals";
import { allowStale, staleAllowed, staleStart, watchStale } from "./stale";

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
/** every node of `n` that is not inside an anchor, and the anchors met */
export function walkFresh(
  n: BNode,
  isAnchor: (m: BNode) => boolean,
  f: (m: BNode) => void,
  met?: (a: BNode) => void
): void {
  f(n);
  for (const sl of n.slots)
    for (const c of sl.nodes) {
      if (isAnchor(c)) met?.(c);
      else walkFresh(c, isAnchor, f, met);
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
  const parseEnv: ParseEnv = {
    parser,
    table,
    freshBelow: options.freshParseBelow ?? 10_000,
    stats,
  };
  function advanceIn(v: LState, tr: Transaction, s: string): LState {
    const e = editOf(v, tr, s);
    const { fromOf: oldFrom, toOf: oldTo } = e;
    {
      stats.reparses++;
      // The page is patched for what changed, but not here: a transaction that is made and dropped (a filter, a test) must leave the page
      // as it is. The patches are kept with the new state and made once the view has taken it (`patchPage`, a plugin).
      const ops: (() => void)[] = [];
      let progSlot: Slot | null = null;
      const { tree, fragments } = parseEdit(parseEnv, e);
      const parsed = performance.now();

      const old = oldRootsOf(e);
      const errors = checkErrors(
        table,
        options.fastErrors !== false,
        e,
        old,
        tree
      );
      const anchors = createAnchors(
        {
          table,
          stats,
          use: options.reconcile !== false && options.anchors !== false,
        },
        e,
        old,
        tree,
        errors
      );
      // The new roots. An old one is kept as it is (the new state SHARES it) where the tree can only say of it what the old tree did
      const kept = new Set<BNode>();
      const unchanged = (from: number, to: number): BNode | null => {
        const o = old.at(from);
        return !o ||
          o.touched ||
          o.to !== to ||
          errors.inDoubt(from, to) ||
          errors.errorBefore(from, to) ||
          hasError(o.node)
          ? null
          : o.node;
      };
      const keepIf = (n: BNode | null, same: boolean): BNode | null => {
        if (!n || !same) return null;
        kept.add(n);
        return n;
      };
      const roots = language.fromTree(
        tree,
        s,
        (from, to, key) => {
          const n = unchanged(from, to);
          return keepIf(n, !!n && keyOfNode(n) === key);
        },
        anchors.enter,
        anchors.inner,
        // (with no error in the tree, a root that is kept is not even read)
        options.skipRoots === false || errors.errs.length > 0
          ? undefined
          : (from, to) => {
              const n = unchanged(from, to);
              return keepIf(n, n?.kind !== "error");
            }
      );
      const errs = errors.clean
        ? roots
            .filter((r) => !kept.has(r))
            .flatMap((r) => errorsOf(table, tree, r.from, r.to))
        : errors.errs;
      // touched roots: the old nodes are kept as far as they are the same (reconcile.ts)
      const env: ReconcileEnv = {
        anchored: anchors.has,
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
            anchors.has,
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
            if (anchors.has(m)) hit = true;
          });
          if (hit) {
            ops.push(() => renderer.forget(n));
            throw new Bail(); // an anchor inside a node that leaves
          }
        },
      };
      /** the old roots that new ones were laid over, and their copies, which are in the new state */
      const reconciled = new Map<BNode, BNode>();
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (kept.has(r)) continue;
        const o = old.at(r.from);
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
        walkFresh(r, anchors.has, () => fresh++);
        stats.nodesCompared += fresh;
        const target = anchors.copyOf(o.node);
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
          continue;
        }
        reconciled.set(o.node, target);
        roots[i] = target;
        stats.rootsReconciled++;
      }
      const dropped = v.roots.filter((r) => !kept.has(r) && !reconciled.has(r));
      for (const r of dropped) ops.push(() => renderer.forget(r));
      const fresh: BNode[] = [];
      const placed = new Set(reconciled.values());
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
        lo = Math.min(lo, tr.changes.mapPos(oldFrom(r), -1));
        hi = Math.max(hi, tr.changes.mapPos(oldTo(r), 1));
      }
      // a reconciled root keeps its widget, unless its range is no longer what the mapped decoration has
      for (const [o, r] of reconciled) {
        const from0 = oldFrom(o);
        const to0 = oldTo(o);
        // (two or more separate changes inside one widget: CodeMirror's tiles for the lines after it come out the wrong length, so the
        // widget is set again then: a block moved into a block that is next to it, and the lines after them were not drawn)
        let inside = 0;
        tr.changes.iterChangedRanges((a, b) => {
          if (a >= from0 && b <= to0) inside++;
        });
        if (
          !drawn(r) ||
          (inside < 2 &&
            tr.changes.mapPos(from0, 1) === r.from &&
            tr.changes.mapPos(to0, -1) === r.to)
        )
          continue;
        drop.add(r.id);
        add.push(decoFor(r).range(r.from, r.to));
        lo = Math.min(lo, tr.changes.mapPos(from0, -1));
        hi = Math.max(hi, tr.changes.mapPos(to0, 1), r.to);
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
      stats.restMs += performance.now() - parsed;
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
        fragments: TreeFragment.addTree(tree, fragments),
        roots: frozen,
        decos,
        errs,
        patches: ops.length ? { ops, prev: v.patches } : v.patches,
      };
    }
  }
  return {
    field,
    stats,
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
