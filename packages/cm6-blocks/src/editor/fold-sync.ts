/*
 * CodeMirror's folds and the editor's collapsed blocks, kept the same.
 *
 * The collapsed blocks are a set of ids (`collapsedField`): the truth. A page that has CodeMirror's own folding (`foldGutter()` or
 * `codeFolding()`, with a fold service from a language package) has a second state, the folded ranges. This keeps the two the same, in
 * every mode, with one translation each way:
 *
 *  - a fold or unfold (the gutter's arrow, the fold keys) of a range that is the fold of a block collapses or expands that block;
 *  - a collapse or expansion of a block (a click, a key, `collapse()`, `collapseAll()`) folds or unfolds the range of that block.
 *
 * Both effects stay in the transaction, so the gutter's arrow shows what the block is. In blocks mode the fold's replacement is under the
 * blocks and is not seen. Nothing happens on a page without CodeMirror's folding (its fold state is not there to be asked).
 *
 * The range of a block is what the page's fold service gives for the line the block starts on, when that is the fold of this block
 * (the gutter then finds its fold); else the block's own: from the end of its first line to just inside its closer.
 *
 * Which block a fold is of cannot always be told from its range (an `if` and its `body` have the same one), so the range each collapsed
 * block was folded at is kept (`foldMap`, moved by the edits) and an unfold takes that range off.
 */
import {
  foldEffect,
  foldable,
  foldedRanges,
  foldService,
  foldState,
  unfoldEffect,
} from "@codemirror/language";
import {
  Annotation,
  EditorState,
  type Extension,
  StateEffect,
  StateField,
  type Transaction,
} from "@codemirror/state";
import { type EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import type { BNode } from "../model/types";
import { changeCollapsed, collapsedField, setCollapsed } from "./id-state";
import { modeField } from "./mode-state";

export interface FoldSyncHost {
  ready(): boolean;
  nodeAt(state: EditorState, pos: number): BNode | null;
  rangeOf(state: EditorState, n: BNode): { from: number; to: number } | null;
  parentOf(state: EditorState, n: BNode): BNode | null;
  /** the node of an id in the tree of a state */
  resolve(state: EditorState, id: number): BNode | undefined;
  /** can the node be collapsed? */
  foldable(n: BNode): boolean;
}

type Range = { from: number; to: number };

const CLOSE = ")]}";

/** the block that a fold of `r` is the fold of: the innermost collapsible block around it that starts on the line it starts on */
function nodeForRange(
  h: FoldSyncHost,
  st: EditorState,
  r: Range
): BNode | null {
  if (r.from >= r.to || r.to > st.doc.length) return null;
  const line = st.doc.lineAt(r.from);
  let n =
    h.nodeAt(st, r.from) ?? (r.from > 0 ? h.nodeAt(st, r.from - 1) : null);
  for (; n && n.kind !== "program"; n = h.parentOf(st, n)) {
    const nr = h.rangeOf(st, n);
    if (!nr) return null;
    // (a block that started on an earlier line is not the one this fold opens)
    if (nr.from < line.from) return null;
    if (nr.from <= r.from && nr.to >= r.to && h.foldable(n)) return n;
  }
  return null;
}

/** the range that folds `n` */
function foldRangeFor(
  h: FoldSyncHost,
  st: EditorState,
  n: BNode
): Range | null {
  const nr = h.rangeOf(st, n);
  if (!nr) return null;
  const line = st.doc.lineAt(nr.from);
  const svc = foldable(st, line.from, line.to);
  if (svc && nodeForRange(h, st, svc)?.id === n.id) return svc;
  if (nr.to <= line.to) return null; // (one line, and the page's fold service has none for it)
  const last = st.doc.sliceString(nr.to - 1, nr.to);
  const to = CLOSE.includes(last) ? nr.to - 1 : nr.to;
  return to > line.to ? { from: line.to, to } : null;
}

/** where the edit of `tr` moves a range of the text before it; null: nothing of it is left */
function placed(tr: Transaction, r: Range): Range | null {
  if (!tr.docChanged) return r;
  const from = tr.changes.mapPos(r.from, 1);
  const to = tr.changes.mapPos(r.to, -1);
  return from < to ? { from, to } : null;
}

/** the range each collapsed block was folded at (a fold that is the fold of two blocks is in it twice) */
const foldMap = StateField.define<ReadonlyMap<number, Range>>({
  create: () => new Map(),
  update(m, tr) {
    const notes = tr.effects.filter((e) => e.is(noteFold));
    if (!(tr.docChanged && m.size) && !notes.length) return m;
    const out = new Map<number, Range>();
    for (const [id, r] of m) {
      const p = placed(tr, r);
      if (p) out.set(id, p);
    }
    for (const e of notes) {
      const v = e.value as { id: number; range: Range | null };
      if (v.range) out.set(v.id, v.range);
      else out.delete(v.id);
    }
    return out;
  },
});
/** the range a block was folded at, or that it no longer is */
const noteFold = StateEffect.define<{ id: number; range: Range | null }>();

/** a transaction that mends the folds to what the collapsed blocks say: its fold and unfold effects are not the page's (a user's unfold collapses nothing back) */
const mended = Annotation.define<boolean>();

const same = (a: Range, b: Range) => a.from === b.from && a.to === b.to;
/** is there a fold of exactly this range? */
function folded(st: EditorState, r: Range): boolean {
  let yes = false;
  foldedRanges(st).between(r.from, r.from, (from, to) => {
    if (from === r.from && to === r.to) yes = true;
  });
  return yes;
}

/** a transaction that is being looked at, and the effects it is to have besides its own */
interface Sync {
  h: FoldSyncHost;
  tr: Transaction;
  /** the state it starts from, the blocks that are collapsed there, and the ranges they were folded at */
  st: EditorState;
  have: ReadonlySet<number>;
  recorded: ReadonlyMap<number, Range>;
  out: StateEffect<unknown>[];
}

/** a fold or unfold of CodeMirror's: the block collapses or expands */
function collapseWhatIsFolded({ h, tr, st, have, recorded, out }: Sync): void {
  const add: number[] = [];
  const remove: number[] = [];
  for (const e of tr.effects) {
    if (e.is(foldEffect)) {
      const n = nodeForRange(h, st, e.value);
      if (n && !have.has(n.id) && !add.includes(n.id)) {
        add.push(n.id);
        out.push(noteFold.of({ id: n.id, range: e.value }));
      }
    } else if (e.is(unfoldEffect)) {
      // (every block folded at this range, and the one it is the fold of)
      const ids = new Set<number>();
      for (const [id, r] of recorded) if (same(r, e.value)) ids.add(id);
      const n = nodeForRange(h, st, e.value);
      if (n) ids.add(n.id);
      for (const id of ids)
        if (have.has(id) && !remove.includes(id)) {
          remove.push(id);
          out.push(noteFold.of({ id, range: null }));
        }
    }
  }
  if (add.length || remove.length)
    out.push(changeCollapsed.of({ add, remove }));
}

/** the blocks that the transaction itself collapses, and those it expands */
function collapsedBy({ tr, have }: Sync): {
  collapse: number[];
  expand: number[];
} {
  const collapse: number[] = [];
  const expand: number[] = [];
  for (const e of tr.effects) {
    if (e.is(changeCollapsed)) {
      for (const id of e.value.add ?? []) if (!have.has(id)) collapse.push(id);
      for (const id of e.value.remove ?? []) if (have.has(id)) expand.push(id);
    } else if (e.is(setCollapsed)) {
      for (const id of e.value) if (!have.has(id)) collapse.push(id);
      for (const id of have) if (!e.value.has(id)) expand.push(id);
    }
  }
  return { collapse, expand };
}

/** the ranges of the blocks `collapse` fold; returns the range of each that has one */
function foldBlocks(
  { h, tr, st, out }: Sync,
  collapse: readonly number[]
): ReadonlyMap<number, Range> {
  const toFold: Range[] = [];
  const noted = new Map<number, Range>();
  for (const id of collapse) {
    const n = h.resolve(st, id);
    const r = n && foldRangeFor(h, st, n);
    const p = r && placed(tr, r);
    if (!p) continue;
    noted.set(id, p);
    if (!folded(st, r) && !toFold.some((x) => same(x, p))) toFold.push(p);
  }
  // (sorted by position: CodeMirror adds the ranges of the folds of one transaction at once, and a range set is built in order)
  toFold.sort((a, b) => a.from - b.from || a.to - b.to);
  for (const p of toFold) out.push(foldEffect.of(p));
  for (const [id, range] of noted) out.push(noteFold.of({ id, range }));
  return noted;
}

/**
 * The ranges of the blocks `expand` unfold, but for one that is also the fold of a block that is still collapsed: `stays` are all the
 * blocks collapsed after the transaction, `noted` the ranges of those it collapses.
 */
function unfoldBlocks(
  { tr, recorded, out }: Sync,
  expand: readonly number[],
  stays: ReadonlySet<number>,
  noted: ReadonlyMap<number, Range>
): void {
  const off: Range[] = [];
  for (const id of expand) {
    const r = recorded.get(id);
    out.push(noteFold.of({ id, range: null }));
    if (!r) continue;
    const shared = [...recorded, ...noted].some(
      ([other, o]) => other !== id && stays.has(other) && same(o, r)
    );
    const p = placed(tr, r);
    if (!shared && p && !off.some((x) => same(x, p))) off.push(p);
  }
  for (const p of off) out.push(unfoldEffect.of(p));
}

/**
 * A cursor that this transaction puts inside a fold: CodeMirror drops that fold without an effect, so the blocks it is of expand in this
 * transaction (`mend` does the same a moment later for what is not seen here, such as a delete).
 */
function expandAtCursor(
  { tr, st, recorded, out }: Sync,
  stays: ReadonlySet<number>,
  noted: ReadonlyMap<number, Range>
): void {
  if (!tr.selection) return;
  const head = tr.selection.main.head;
  const inside = (r: Range): boolean => r.from < head && r.to > head;
  const dropped: Range[] = [];
  foldedRanges(st).between(0, st.doc.length, (from, to) => {
    const p = placed(tr, { from, to });
    if (p && inside(p)) dropped.push(p);
  });
  for (const e of [...tr.effects, ...out])
    if (e.is(foldEffect) && inside(e.value)) dropped.push(e.value);
  if (!dropped.length) return;
  const isDropped = (r: Range | null): boolean =>
    !!r && dropped.some((d) => same(d, r));
  const ids = new Set<number>();
  for (const [id, r] of recorded) if (isDropped(placed(tr, r))) ids.add(id);
  for (const [id, r] of noted) if (isDropped(r)) ids.add(id);
  const gone = [...ids].filter((id) => stays.has(id));
  if (!gone.length) return;
  for (const id of gone) out.push(noteFold.of({ id, range: null }));
  out.push(changeCollapsed.of({ remove: gone }));
}

/** keep CodeMirror's folds and the collapsed blocks the same (see the top of this file) */
export function foldSync(h: FoldSyncHost): Extension {
  const extender = EditorState.transactionExtender.of((tr) => {
    const st = tr.startState;
    if (!st.field(foldState, false) || !h.ready()) return null;
    const have = st.field(collapsedField);
    const out: StateEffect<unknown>[] = [];
    const sync: Sync = { h, tr, st, have, recorded: st.field(foldMap), out };
    if (!tr.docChanged && !tr.annotation(mended)) collapseWhatIsFolded(sync);
    const { collapse, expand } = collapsedBy(sync);
    const noted = foldBlocks(sync, collapse);
    const stays = new Set(have);
    for (const id of expand) stays.delete(id);
    for (const id of collapse) stays.add(id);
    unfoldBlocks(sync, expand, stays, noted);
    expandAtCursor(sync, stays, noted);
    return out.length ? { effects: out } : null;
  });

  // What the transaction filters and the extender above cannot see, because it is done to the state after them, is mended a moment later (never
  // in the update itself: a view cannot be changed while it is being updated): a fold that CodeMirror drops without an effect (the cursor moves
  // into it, its text is deleted) expands the block; a block that the reparse no longer has leaves its fold behind; a collapsed block that
  // came to span lines, or came back with an undo, gets its fold.
  // It waits while an input method is composing text (`compositionStarted`): CodeMirror keeps the text node that is being composed as it is,
  // and a fold put over that text leaves lines out of its drawing, which throws at the next change (soak seeds 30014385 and 30017530). What
  // waited is mended when the composition ends, or at the next update after it (a browser that never says that it ended).
  const mend = ViewPlugin.fromClass(
    class {
      // (a view that is given a whole new state (`setState`) has its plugins made again and sees no update: mend what that state has)
      constructor(view: EditorView) {
        pending.set(view, { gone: new Set(), run: () => mendNow(view) });
        queueMicrotask(() => settleFolds(view));
      }
      update(u: ViewUpdate) {
        if (!u.startState.field(foldState, false) || !h.ready()) return;
        if (waiting.has(u.view) && !u.view.compositionStarted) {
          waiting.delete(u.view);
          queueMicrotask(() => settleFolds(u.view));
        }
        const unchanged =
          !u.docChanged &&
          u.startState.field(collapsedField) ===
            u.state.field(collapsedField) &&
          !u.selectionSet &&
          // (the page's fold service came or went, as with a change of mode: the ranges the blocks fold at are other ones)
          u.startState.facet(foldService) === u.state.facet(foldService);
        if (unchanged) return;
        const gone = silentlyDropped(u);
        const first = !pending.has(u.view);
        const job = pending.get(u.view) ?? {
          gone: new Set<number>(),
          run: () => mendNow(u.view),
        };
        for (const id of gone) job.gone.add(id);
        pending.set(u.view, job);
        if (first) queueMicrotask(() => settleFolds(u.view));
      }
    },
    {
      eventObservers: {
        // (a moment later: CodeMirror's own observer of this event is the one that ends the composition)
        compositionend(_e, view) {
          if (waiting.delete(view)) queueMicrotask(() => settleFolds(view));
        },
      },
    }
  );

  /** the ids of the collapsed blocks whose fold CodeMirror dropped in this update, with no effect to say so */
  function silentlyDropped(u: ViewUpdate): Set<number> {
    const gone = new Set<number>();
    const before = foldedRanges(u.startState);
    if (!before.size) return gone;
    const after = foldedRanges(u.state);
    const unfolded = new Set<string>();
    for (const tr of u.transactions)
      for (const e of tr.effects)
        if (e.is(unfoldEffect)) unfolded.add(`${e.value.from}:${e.value.to}`);
    const recorded = u.startState.field(foldMap);
    const now = u.state.field(collapsedField);
    before.between(0, u.startState.doc.length, (from, to) => {
      if (unfolded.has(`${from}:${to}`)) return;
      const a = u.changes.mapPos(from, 1);
      const b = u.changes.mapPos(to, -1);
      let kept = false;
      after.between(a, a, (f, t) => {
        if (f === a && t === b) kept = true;
      });
      if (kept || a >= b) return;
      for (const [id, r] of recorded)
        if (same(r, { from, to }) && now.has(id)) gone.add(id);
    });
    return gone;
  }

  function mendNow(view: EditorView): void {
    const job = pending.get(view);
    if (!job) return;
    if (view.compositionStarted) {
      waiting.add(view);
      return;
    }
    pending.delete(view);
    if (!view.dom.isConnected) return;
    const st = view.state;
    if (!st.field(foldState, false) || !h.ready()) return;
    const have = st.field(collapsedField);
    const gone = [...job.gone].filter((id) => have.has(id));
    if (gone.length) {
      // (the next update mends the rest)
      view.dispatch({ effects: changeCollapsed.of({ remove: gone }) });
      return;
    }
    const recorded = st.field(foldMap);
    const effects: StateEffect<unknown>[] = [];
    const wanted = new Map<number, Range>();
    for (const id of have) {
      const n = h.resolve(st, id);
      const r = n && foldRangeFor(h, st, n);
      if (r) wanted.set(id, r);
    }
    // Where the text is typed, a fold never closes over the cursor: a collapsed block that came to span lines under the typing expands, as when
    // the cursor moves into its fold. (One whose fold already had the cursor in it keeps it: only its range is another one now.)
    const head = st.selection.main.head;
    const hidden = (r: Range | undefined): boolean =>
      !!r && r.from < head && r.to > head;
    const over = [...wanted].filter(
      ([id, r]) => hidden(r) && !folded(st, r) && !hidden(recorded.get(id))
    );
    if (over.length && st.field(modeField).mode !== "blocks") {
      view.dispatch({
        effects: changeCollapsed.of({ remove: over.map(([id]) => id) }),
      });
      return;
    }
    const wantedRanges = [...wanted.values()];
    const off: Range[] = [];
    for (const [id, r] of recorded) {
      if (wanted.get(id) && same(wanted.get(id) as Range, r)) continue;
      effects.push(noteFold.of({ id, range: wanted.get(id) ?? null }));
      if (
        folded(st, r) &&
        !wantedRanges.some((w) => same(w, r)) &&
        !off.some((x) => same(x, r))
      )
        off.push(r);
    }
    const on: Range[] = [];
    for (const [id, r] of wanted) {
      if (!recorded.has(id)) effects.push(noteFold.of({ id, range: r }));
      if (!folded(st, r) && !on.some((x) => same(x, r))) on.push(r);
    }
    on.sort((a, b) => a.from - b.from || a.to - b.to);
    for (const r of off) effects.push(unfoldEffect.of(r));
    for (const r of on) effects.push(foldEffect.of(r));
    if (effects.length)
      view.dispatch({ effects, annotations: mended.of(true) });
  }
  return [foldMap, extender, mend];
}

/** what waits to be mended, by view */
const pending = new WeakMap<
  EditorView,
  { gone: Set<number>; run: () => void }
>();
/** the views whose folds are mended when the composition in them is over */
const waiting = new WeakSet<EditorView>();

/** mend the folds of a view now rather than a moment after its last update (the soak checks the state at once) */
export function settleFolds(view: EditorView): void {
  pending.get(view)?.run();
}
