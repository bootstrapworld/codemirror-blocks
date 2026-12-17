/**
 * A page's atomic ranges lock the blocks inside them. A page puts a range into `EditorView.atomicRanges` to say "the cursor skips this";
 * a block that lies wholly inside one is taken to be locked, and no edit may touch it. An edit that touches a locked block is refused
 * whole, before the document changes (a transaction filter, so nothing reaches the undo history), whatever made it: typing, paste, delete,
 * drag, a move or the editor's API. A range that only brushes a block (a fold placeholder over its last line, say) does not lock it.
 *
 * The editor's own atomic ranges (its blocks) are in the same facet; they are left out by identity (`own`).
 */
import type { EditorState, Extension, Transaction } from "@codemirror/state";
import { EditorState as ES } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { walk } from "../model/doc";
import type { BNode } from "../model/types";

export interface AtomicLockHost {
  /** the editor's own provider, which is not the page's */
  own: (view: EditorView) => unknown;
  view(): EditorView | null;
  /** the roots of a state */
  roots(state: EditorState): readonly BNode[];
  /** the blocks are drawn (the lock is of blocks: in text mode there are none) */
  blocksMode(): boolean;
  /** the refusal, for the ears and the eyes */
  refuse(): void;
}

export const LOCKED = "This block is locked";

type Span = { from: number; to: number };

/** the page's atomic ranges, as of the view's state */
function pageRanges(h: AtomicLockHost, state: EditorState): Span[] {
  const view = h.view();
  if (!view || view.state !== state) return [];
  const out: Span[] = [];
  for (const p of state.facet(EditorView.atomicRanges)) {
    if (p === h.own) continue;
    const set = p(view);
    for (const it = set.iter(); it.value; it.next())
      out.push({ from: it.from, to: it.to });
  }
  return out;
}

/** the blocks of a state that lie wholly inside one of the page's atomic ranges */
function lockedNodes(h: AtomicLockHost, state: EditorState): BNode[] {
  const ranges = pageRanges(h, state);
  if (!ranges.length) return [];
  const out: BNode[] = [];
  for (const r of h.roots(state))
    walk(r, (n) => {
      if (n.to <= n.from) return;
      if (ranges.some((a) => n.from >= a.from && n.to <= a.to)) out.push(n);
    });
  return out;
}

/** the spans of the locked blocks */
export const lockedBlocks = (h: AtomicLockHost, state: EditorState): Span[] =>
  lockedNodes(h, state).map((n) => ({ from: n.from, to: n.to }));

/** the ids of the locked blocks (none in text mode, where there are no blocks) */
export function lockedIds(h: AtomicLockHost, state: EditorState): Set<number> {
  return new Set(h.blocksMode() ? lockedNodes(h, state).map((n) => n.id) : []);
}

/** does a change of [a, b) (an insertion when a = b) touch the span? */
const touches = (a: number, b: number, s: Span): boolean =>
  a === b ? s.from < a && a < s.to : a < s.to && b > s.from;

/** does the transaction change a locked block? (the changes are read in the document it starts from) */
export function touchesLocked(h: AtomicLockHost, tr: Transaction): boolean {
  if (!tr.docChanged || !h.blocksMode()) return false;
  const locked = lockedBlocks(h, tr.startState);
  if (!locked.length) return false;
  let hit = false;
  tr.changes.iterChangedRanges((a, b) => {
    if (!hit && locked.some((s) => touches(a, b, s))) hit = true;
  });
  return hit;
}

/**
 * The filter. The history's undo and redo skip the filters (`filter: false`), so the editor asks `touchesLocked` of them itself, where it
 * dispatches (lezer-view.ts).
 */
export function atomicLock(h: AtomicLockHost): Extension {
  return ES.transactionFilter.of((tr) => {
    if (!touchesLocked(h, tr)) return tr;
    h.refuse();
    return [];
  });
}
