/*
 * The Lezer tree of the text after an edit. It is made from the old tree (Lezer's incremental parse), which is fast but is not always what a
 * parse of the same text from nothing gives. `misread` looks for the signs of that, each a way it was seen to go wrong, and the text is then
 * read again from nothing.
 */
import type { ChangeDesc } from "@codemirror/state";
import { Tree, TreeFragment } from "@lezer/common";
import type { Parser } from "@lezer/common";
import type { LezerStats } from "../editor/internals";
import type { BlockTable } from "../language/lezer";
import type { ChangedRange, Edit } from "./edit";
import { hasDamage } from "./edit-errors";
import { firstIndex } from "./first-index";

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
  changes: readonly ChangedRange[]
): boolean => {
  // (many changes in one list are in the same few nodes: each is looked through once. A small node, in a buffer, has no tree of its own)
  const done = new Set<Tree>();
  for (const c of changes) {
    for (const [pos, side] of [
      [c.fromB, -1],
      [c.fromB, 1],
      [c.toB, -1],
      [c.toB, 1],
    ] as const) {
      for (let n = tree.resolveInner(pos, side); n.parent; n = n.parent) {
        const own = n.tree;
        if (own && done.has(own)) continue;
        if (own) done.add(own);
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
 * cost is a parse of the two statements and what is between them (and of the change), not of the document. Changes whose stretches meet are
 * read as one: 1,600 changes in one statement are one parse of it, not 1,600
 */
const differsAround = (
  tree: Tree,
  text: string,
  changes: readonly ChangedRange[],
  parse: (text: string) => Tree
): boolean => {
  const stretches: { from: number; to: number }[] = [];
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
    const last = stretches[stretches.length - 1];
    if (last && from < last.to) {
      last.from = Math.min(last.from, from);
      last.to = Math.max(last.to, to);
    } else stretches.push({ from, to });
  }
  for (const { from, to } of stretches) {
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

/** what the parse reads from the editor */
export interface ParseEnv {
  parser: Parser;
  table: BlockTable;
  /** a text shorter than this is always read from nothing */
  freshBelow: number;
  stats: LezerStats;
}

/**
 * Whether `tree`, parsed incrementally from the old state's, shows a sign that a parse of the text from nothing would read it otherwise.
 * Being wrong costs one more parse.
 */
function misread(env: ParseEnv, e: Edit, tree: Tree): boolean {
  const { v, tr, changes, s } = e;
  // A tree that had an error and now has none: Lezer's incremental parse can keep the structure that the recovery gave to the text after the
  // error, and the text that is now right reads differently from a fresh parse (a Python body that goes on past its dedent).
  if (v.errs.length && !hasDamage(env.table, tree, s)) return true;
  // Lost blocks: after an edit inside a long comment that follows other statements, the tree has the comment and what is after it, and
  // nothing of the statements before it, though there is no error. Text that no top-level node covers is the sign.
  if (lostText(tree, s)) return true;
  // Statements BEFORE the change read differently, with no error: a Python body that goes on over the statements after it when an edit at the
  // end of the document is undone. The top-level nodes that end before the roots next to the change should be what they were.
  const { fromA } = changes[0];
  const near = firstIndex(v.roots.length, (i) => e.toAt(i) >= fromA);
  if (near > 1 && !sameBefore(v.tree, tree, e.fromAt(near - 1))) return true;
  // Statements AFTER the change: Lezer can reuse one of them with a body that it keeps from before, over what is now there, after an edit far
  // above it. The top-level nodes after the change should be those of the old tree moved by it. (A real change of what follows, an unclosed
  // bracket, is read again too.)
  const last = changes[changes.length - 1];
  if (!sameAfter(v.tree, tree, last.toA, last.toB, tr.changes.desc))
    return true;
  // A malformed node around the change: a child that is not inside it, after an edit inside a comment.
  if (malformedAround(tree, changes)) return true;
  // The nodes around the change should read as a fresh parse of that stretch alone reads them.
  return differsAround(tree, s, changes, (t) => env.parser.parse(t));
}

/** The tree of the text after the edit `e`, and the fragments of the old tree that it was made from (none: the text was read from nothing). */
export function parseEdit(
  env: ParseEnv,
  e: Edit
): { tree: Tree; fragments: readonly TreeFragment[] } {
  const { parser, stats } = env;
  // (a small document is read from nothing, so the incremental parse's divergences cannot happen; its fresh tree still gives the fragments
  // for the edit that takes the document past the threshold)
  const small = e.s.length < env.freshBelow;
  if (small) stats.freshParses++;
  let fragments = small
    ? []
    : TreeFragment.applyChanges(e.v.fragments, e.changes);
  const started = performance.now();
  let tree = parser.parse(e.s, fragments);
  if (fragments.length && misread(env, e, tree)) {
    fragments = [];
    tree = parser.parse(e.s);
  }
  stats.parseMs += performance.now() - started;
  return { tree, fragments };
}
