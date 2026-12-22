/*
 * The next state after an edit. The steps, in order:
 *   1. parse the text, incrementally where that can be trusted (parse-edit.ts)
 *   2. see which old roots the edit touches (edit.ts), and where its errors make other text read differently (edit-errors.ts)
 *   3. build the new roots; old roots, and old blocks inside a touched root (anchors.ts), are taken as they are (`buildRoots`)
 *   4. lay each touched root over a copy of the old one, so that the blocks that stayed the same keep their ids and elements (`layOver`)
 *   5. bring the decorations and the indexes along: only the entries of the roots that changed
 * So an edit is paid for by the roots near it, not by the document.
 */
import type { Transaction } from "@codemirror/state";
import type { Decoration } from "@codemirror/view";
import { TreeFragment } from "@lezer/common";
import type { Parser, Tree } from "@lezer/common";
import { widgetNode } from "../draw/root-widget";
import type { Renderer } from "../draw/render";
import type { InternalOptions, LezerStats } from "../editor/internals";
import { hasError, keyOfNode } from "../language/lezer";
import type { BlockTable, LezerLanguage } from "../language/lezer";
import { createAnchors } from "./anchors";
import type { Anchors } from "./anchors";
import { walk } from "./doc";
import { editOf, oldRootsOf } from "./edit";
import type { Edit, OldRoots } from "./edit";
import { checkErrors, errorsOf } from "./edit-errors";
import type { ErrorCheck } from "./edit-errors";
import { drawn } from "./node";
import { parseEdit } from "./parse-edit";
import { Bail, compatible, reconcile } from "./reconcile";
import type { ReconcileEnv } from "./reconcile";
import type { LState } from "./state";
import type { BNode } from "./types";

/** what an edit needs from the editor and its tree state */
export interface AdvanceHost {
  options: InternalOptions;
  parser: Parser;
  table: BlockTable;
  language: LezerLanguage;
  renderer: Renderer;
  stats: LezerStats;
  /** the decoration of a root: the widget that draws it */
  decoFor(root: BNode): Decoration;
  /** put roots into a state; those that are new hold absolute offsets, which are made relative to their starts */
  publish(
    roots: BNode[],
    fresh: Iterable<BNode>,
    length: number
  ): Pick<LState, "roots" | "prog" | "stamp">;
}

/** the roots of the new state, and what became of the old ones */
interface NewRoots {
  roots: BNode[];
  /** old roots that are in the new state as they are (SHARED, before the change or after it: a root's offsets are relative to its start) */
  kept: ReadonlySet<BNode>;
  /** old roots that a new one was laid over, each with its copy, which is in the new state */
  reconciled: ReadonlyMap<BNode, BNode>;
  /** old roots that are gone */
  dropped: BNode[];
  /** roots that no old one stands for */
  fresh: BNode[];
}

/** every node of `n` that is not inside an anchor, and the anchors met */
function walkFresh(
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
function relink(n: BNode): void {
  for (const sl of n.slots)
    for (const c of sl.nodes) {
      c.parent = n;
      c.slot = sl;
      relink(c);
    }
}

export function createAdvance(
  host: AdvanceHost
): (v: LState, tr: Transaction, s: string) => LState {
  const { options, table, language, renderer, stats } = host;
  const parseEnv = {
    parser: host.parser,
    table,
    freshBelow: options.freshParseBelow ?? 10_000,
    stats,
  };
  const anchorEnv = {
    table,
    stats,
    use: options.reconcile !== false && options.anchors !== false,
  };

  /** The roots of the new tree, where an old one is kept as it is if the tree can only say of it what the old tree did. */
  function buildRoots(
    e: Edit,
    tree: Tree,
    old: OldRoots,
    errors: ErrorCheck,
    anchors: Anchors
  ): { built: BNode[]; kept: Set<BNode> } {
    const kept = new Set<BNode>();
    const keepIf = (
      from: number,
      to: number,
      same: (n: BNode) => boolean
    ): BNode | null => {
      const o = old.at(from);
      if (
        !o ||
        o.touched ||
        o.to !== to ||
        errors.inDoubt(from, to) ||
        errors.errorBefore(from, to) ||
        hasError(o.node) ||
        !same(o.node)
      )
        return null;
      kept.add(o.node);
      return o.node;
    };
    const built = language.fromTree(
      tree,
      e.s,
      (from, to, key) => keepIf(from, to, (n) => keyOfNode(n) === key),
      anchors.enter,
      anchors.inner,
      // (with no error in the tree, a root that is kept is not even read)
      options.skipRoots === false || errors.errs.length > 0
        ? undefined
        : (from, to) => keepIf(from, to, (n) => n.kind !== "error")
    );
    return { built, kept };
  }

  /**
   * Lay each touched root over a copy of the old root that was there (reconcile.ts): the old nodes are kept as far as they are the same. What
   * the page then needs is added to `ops`.
   */
  function layOver(
    e: Edit,
    built: BNode[],
    kept: ReadonlySet<BNode>,
    old: OldRoots,
    anchors: Anchors,
    ops: (() => void)[]
  ): NewRoots {
    const env: ReconcileEnv = {
      anchored: anchors.has,
      // (the patch reads the list as it was when the change was made: the later changes of the same list are made after it)
      apply: (c) => {
        const slot = { ...c.slot, nodes: c.slot.nodes.slice() };
        ops.push(() => renderer.apply({ ...c, slot }));
      },
      refresh: (n) => ops.push(() => renderer.refresh(n)),
      added: (n) =>
        walkFresh(
          n,
          anchors.has,
          () => stats.nodesRebuilt++,
          () => {
            throw new Bail(); // an anchor inside a node that is new here: it cannot also be where it was
          }
        ),
      removed: (n) =>
        walk(n, (m) => {
          if (anchors.has(m)) throw new Bail(); // an anchor inside a node that leaves
        }),
    };
    const reconciled = new Map<BNode, BNode>();
    const layOne = (r: BNode): BNode => {
      const o = old.at(r.from)?.node;
      if (
        options.reconcile === false ||
        !o ||
        reconciled.has(o) ||
        o.kind === "error" ||
        r.kind === "error" ||
        !compatible(o, r)
      )
        return r;
      walkFresh(r, anchors.has, () => stats.nodesCompared++);
      const copy = anchors.copyOf(o);
      const mark = ops.length;
      try {
        reconcile(copy, r, env);
      } catch (err) {
        if (!(err instanceof Bail)) throw err;
        // an anchor could not be placed: the old root is dropped, the new one (anchors and all) is used as it is
        stats.anchorBails++;
        relink(r);
        // (the patches made so far were for the copy, which is dropped with the old root: the root's elements go with it, below)
        ops.length = mark;
        return r;
      }
      reconciled.set(o, copy);
      stats.rootsReconciled++;
      return copy;
    };
    const roots = built.map((r) => (kept.has(r) ? r : layOne(r)));
    const dropped = e.v.roots.filter((r) => !kept.has(r) && !reconciled.has(r));
    for (const r of dropped) ops.push(() => renderer.forget(r));
    const copies = new Set(reconciled.values());
    const fresh = roots.filter((r) => !kept.has(r) && !copies.has(r));
    stats.rootsKept += roots.length - copies.size - fresh.length;
    stats.rootsRebuilt += fresh.length;
    for (const r of fresh) {
      let nodes = 0;
      walk(r, () => nodes++);
      stats.nodesRebuilt += nodes;
      stats.maxRootNodes = Math.max(stats.maxRootNodes, nodes);
    }
    return { roots, kept, reconciled, dropped, fresh };
  }

  /**
   * The state after `tr`, a pure function of `v` and `tr` (`v` is not always the state the view holds: a test or a filter makes a state from
   * an old one). The old roots' places are read from `v`; the new roots are in no state yet: they hold absolute offsets until they are
   * published. Nothing here reads the editor's held state.
   */
  return (v, tr, s) => {
    stats.reparses++;
    const e = editOf(v, tr, s);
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
    const anchors = createAnchors(anchorEnv, e, old, tree, errors);
    const { built, kept } = buildRoots(e, tree, old, errors, anchors);
    const errs = errors.clean
      ? built
          .filter((r) => !kept.has(r))
          .flatMap((r) => errorsOf(table, tree, r.from, r.to))
      : errors.errs;
    // The page is patched for what changed, but not here: a transaction that is made and dropped (a filter, a test) must leave the page as it
    // is. The patches are kept with the new state and made once the view has taken it (`patchPage`, a plugin).
    const ops: (() => void)[] = [];
    const next = layOver(e, built, kept, old, anchors, ops);
    const { roots, reconciled, dropped, fresh } = next;
    const placed = new Set(reconciled.values());
    const { fromOf: oldFrom, toOf: oldTo } = e;
    let decos = v.decos.map(tr.changes);
    // (the widgets are looked up by the id of their root: a root that was copied is the same block)
    const drop = new Set(dropped.filter(drawn).map((r) => r.id));
    const add = fresh
      .filter(drawn)
      .map((r) => host.decoFor(r).range(r.from, r.to));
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
      add.push(host.decoFor(r).range(r.from, r.to));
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
    const held = host.publish(
      next.roots,
      [...next.fresh, ...next.reconciled.values()],
      s.length
    );
    if (next.dropped.length || next.fresh.length)
      ops.push(() => renderer.renumberSlot(held.prog.slots[0]));
    stats.restMs += performance.now() - parsed;
    return {
      ...held,
      starts,
      ranks,
      ids,
      tree,
      fragments: TreeFragment.addTree(tree, fragments),
      decos,
      errs,
      patches: ops.length ? { ops, prev: v.patches } : v.patches,
    };
  };
}
