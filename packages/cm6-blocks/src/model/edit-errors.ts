/*
 * The parse errors after an edit, and what they say about the old roots that no change is in (`checkErrors`).
 *
 * A change can alter how UNCHANGED text after it reads without touching it (an unclosed bracket makes the newlines after it mean nothing; a
 * dedent moves a line out of a body). That always changes the error nodes after the change (found by the fuzzer on a larger program). So if
 * the error nodes beyond the last root the change touched are not the old ones (moved by the change), no root between the first change and
 * the last error node is kept without being compared. A document that has errors but whose errors the change leaves alone keeps its fast path.
 */
import type { SyntaxNode, Tree } from "@lezer/common";
import { BlockTable, isDamage } from "../language/lezer";
import type { Edit, OldRoots } from "./edit";
import { firstIndex } from "./first-index";
import type { Span } from "./state";

/** where the damage in `tree`, the parse of `text`, is (of the nodes that touch [from, to]), in the order of the tree */
export function errorsOf(
  table: BlockTable,
  tree: Tree,
  text: string,
  from = 0,
  to = tree.length
): Span[] {
  const out: Span[] = [];
  tree.iterate({
    from,
    to,
    enter: (n) => {
      if (isDamage(table, n, text)) out.push([n.from, n.to]);
    },
  });
  return out;
}
/** is there damage in `tree` (in the nodes that touch [from, to])? It stops at the first */
export function hasDamage(
  table: BlockTable,
  tree: Tree,
  text: string,
  from = 0,
  to = tree.length
): boolean {
  let found = false;
  tree.iterate({
    from,
    to,
    enter: (n) => {
      if (isDamage(table, n, text)) found = true;
      return !found;
    },
  });
  return found;
}
export const byPlace = (a: Span, b: Span): number => a[0] - b[0] || a[1] - b[1];

export interface ErrorCheck {
  /** the errors of the new tree, sorted (none when `clean`: see there) */
  errs: Span[];
  /**
   * The document had no error, and the edit made none in what it touched: errors are then looked for only in the roots that are built again
   * (the others are the old ones, which had none), instead of walking the whole tree. A change that makes errors in roots it does not touch is
   * not seen by this (the slow path sees it; the fuzzers compare with a fresh parse).
   */
  clean: boolean;
  /** can the old text that is now at [from, to] read differently, though no change is in it? */
  inDoubt(from: number, to: number): boolean;
  /** is there an error of the new tree in [from, to], before the first change? The old node there is not what the tree gives */
  errorBefore(from: number, to: number): boolean;
}

/**
 * Whether the part of the new tree that the edit touched has an error. An error that the change makes in the roots it touches can make the
 * parser read the text after them differently, with no change there: zero-width error nodes where it recovers. The touched part is small; no
 * error in it, and none before: the rest is the old text read the same.
 */
function touchedErr(
  table: BlockTable,
  e: Edit,
  old: OldRoots,
  tree: Tree
): boolean {
  let lo = e.changes[0].fromB;
  let hi = e.changes[e.changes.length - 1].toB;
  for (const k of old.touched) {
    const [from, to] = e.moved(e.fromAt(k), e.toAt(k));
    lo = Math.min(lo, from);
    hi = Math.max(hi, to);
  }
  // (the top-level node of the new tree that ends the touched part can be longer than the roots that were: an unclosed `(` makes the parser
  // read on over the roots after it, to where it recovers, with a zero-width error at the start of the next statement. The touched part goes
  // to the end of that node, and to the start of the one after it)
  let end: SyntaxNode | null = tree.resolve(hi, -1);
  while (end && end.parent && end.parent.parent) end = end.parent;
  if (end && end.parent) {
    hi = Math.max(hi, end.to);
    const next = end.nextSibling;
    if (next) hi = Math.max(hi, next.from);
  }
  // (one more at each end: a recovery node of no width at the end of the touched part, `(` + a comment + the recovery, is not inside it)
  return hasDamage(table, tree, e.s, Math.max(0, lo - 1), hi + 1);
}

export function checkErrors(
  table: BlockTable,
  /** `clean` may be answered (`InternalOptions.fastErrors`) */
  fast: boolean,
  e: Edit,
  old: OldRoots,
  tree: Tree
): ErrorCheck {
  const { v, tr, changes, fromAt, toAt, moved } = e;
  if (fast && !v.errs.length && !touchedErr(table, e, old, tree))
    return {
      errs: [],
      clean: true,
      inDoubt: () => false,
      errorBefore: () => false,
    };
  // (all of the new tree's: an incremental parse can make an error before the first change, made by the text after it, in a root that no
  // change touches; that root is then not kept)
  const key = (x: Span): string => x[0] + ":" + x[1];
  const merged = new Map(errorsOf(table, tree, e.s).map((x) => [key(x), x]));
  const errs = [...merged.values()].sort(byPlace);
  /** are the errors `was` of the old tree, moved by the change, the errors `now` of the new one? */
  const same = (was: Span[], now: Span[]): boolean =>
    was.length === now.length &&
    was.every((x, i) => key(moved(...x)) === key(now[i]));
  const { fromA, fromB } = changes[0];
  const oldEnd = old.last >= 0 ? toAt(old.last) : fromA;
  const newEnd = tr.changes.mapPos(oldEnd, 1);
  const sameBeyond = same(
    v.errs.filter((x) => x[0] >= oldEnd),
    errs.filter((x) => x[0] >= newEnd)
  );
  // (the roots between two touched ones, which a change in the first can make read differently: their errors, old and new)
  let sameInside = true;
  for (let k = 0; k <= old.last && sameInside; k++) {
    if (old.touched.has(k) || toAt(k) < fromA) continue;
    const within =
      ([from, to]: Span) =>
      (x: Span): boolean =>
        x[0] >= from && x[1] <= to;
    sameInside = same(
      v.errs.filter(within([fromAt(k), toAt(k)])),
      errs.filter(within(moved(fromAt(k), toAt(k))))
    );
  }
  // (an error in the touched part, old or new, even where the same ones are left beyond it: how the parser recovers can be read another way in
  // the roots after it with no error of theirs moved, `[]` as an array or as a pattern)
  const nearError =
    errs.some((x) => x[0] <= newEnd && x[1] >= fromB) ||
    v.errs.some((x) => x[0] <= oldEnd && x[1] >= fromA);
  // what is in doubt: from the first change to the last error (-1: nothing)
  let first = fromB;
  let last =
    sameBeyond && sameInside && !nearError
      ? -1
      : errs.reduce((m, x) => Math.max(m, x[1]), -1);
  if (v.errs.length && !errs.length) {
    // (the text is mended: a broken text can make the parser read a statement anywhere in it another way with no error inside it, a Rust
    // `if x {}` as the struct value `x {}`, so no old root is kept without being read again)
    first = 0;
    last = e.s.length;
  } else if (v.errs.some((x) => !merged.has(key(moved(...x))))) {
    // (mended in part: one of the old errors is gone while others stay, so the same can happen to the text after the change)
    last = e.s.length;
  }
  return {
    errs,
    clean: false,
    inDoubt: (from, to) => last >= 0 && to >= first && from <= last,
    errorBefore(from, to) {
      if (to >= first) return false;
      const k = firstIndex(errs.length, (i) => errs[i][0] >= from);
      return (
        (k < errs.length && errs[k][0] <= to) ||
        (k > 0 && errs[k - 1][1] >= from)
      );
    },
  };
}
