/*
 * Blocks that a parse error cuts out of one word. A parser that cannot read a text makes pieces of it right against each other, with nothing between
 * them: the `10px` of a CSS rule is an error `10` and a rule `px`, the `<!-a` of XML an error `<` and the text `!-a`, `1end` two statements. A move
 * that takes one of them, or puts a block between them, pulls the word apart. So such pieces of one list are moved together, and no block goes
 * between them. A program without errors has none (`f(a)`, `a+b` and `<b>x</b><i>y</i>` touch as they should).
 */
import type { Span } from "./state";
import type { BNode, Slot } from "./types";

export interface GlueHost {
  /** the parse errors of the state the view holds */
  errs(): readonly Span[];
  /** the text between two offsets, "" beyond its ends */
  slice(from: number, to: number): string;
  slotOf(n: BNode): Slot | null;
}

/** can this character be in the middle of what the eye reads as one word? (Not a space, a bracket, a comma or a semicolon) */
export const isInner = (c: string | undefined): boolean =>
  !!c && /[^\s()[\]{},;]/.test(c);

export function createGlue(host: GlueHost) {
  let of: readonly Span[] | null = null;
  /** where the parse errors start and end; true: one that has text (a whole tag, `<td>` that nothing closes, is no part of the word beside it) */
  let edges = new Map<number, boolean>();
  function edgeAt(pos: number): boolean | undefined {
    const errs = host.errs();
    if (errs !== of) {
      of = errs;
      edges = new Map();
      for (const [from, to] of errs) {
        if (/^<[^]*>$/.test(host.slice(from, to))) continue;
        for (const at of [from, to])
          edges.set(at, from < to || edges.get(at) === true);
      }
    }
    return edges.get(pos);
  }

  /** is `pos`, where a block ends and another (or an error) starts, in the middle of a word that an error cuts there? */
  function cutsWord(pos: number, ...beside: BNode[]): boolean {
    const hasText = edgeAt(pos);
    if (hasText === undefined) return false;
    // (a sign or a comment is a word of its own, whatever it touches)
    if (beside.some((n) => /^(comment|operator|keyword)$/.test(n.kind)))
      return false;
    const left = host.slice(pos - 1, pos);
    const right = host.slice(pos, pos + 1);
    // (one tag ends and another starts: `<a><]/a>`)
    if (left === ">" && right === "<") return false;
    // (where something is missing, a tag can still be beside a text as it should: `a<b>`)
    return (
      isInner(left) &&
      isInner(right) &&
      (hasText || (left !== ">" && right !== "<"))
    );
  }

  /** the index in `nodes` of the piece that `nodes[i]` is glued to on the side `dir`, or -1 (an error with no text can be between them) */
  function gluedTo(nodes: readonly BNode[], i: number, dir: 1 | -1): number {
    const n = nodes[i];
    if (n.from === n.to) return -1;
    let j = i + dir;
    while (j >= 0 && j < nodes.length && nodes[j].from === nodes[j].to)
      j += dir;
    const other = nodes[j] as BNode | undefined;
    const pos = dir > 0 ? n.to : n.from;
    return other &&
      pos === (dir > 0 ? other.from : other.to) &&
      cutsWord(pos, n, other)
      ? j
      : -1;
  }
  const isPlain = (slot: Slot | null): slot is Slot =>
    !!slot && slot.kind === "list" && !slot.pieces && host.errs().length > 0;

  /** the last piece on the side `dir` of the word that `nodes[i]` is in */
  function endOf(nodes: readonly BNode[], i: number, dir: 1 | -1): number {
    for (let j = i; j >= 0; j = gluedTo(nodes, j, dir)) i = j;
    return i;
  }

  /** `n` and the pieces of its list that are one word with it, in the order of the text */
  function wordOf(n: BNode): BNode[] {
    const slot = host.slotOf(n);
    if (!isPlain(slot) || (edgeAt(n.from) ?? edgeAt(n.to)) === undefined)
      return [n];
    const { nodes } = slot;
    const i = nodes.indexOf(n);
    if (i < 0) return [n];
    return nodes
      .slice(endOf(nodes, i, -1), endOf(nodes, i, 1) + 1)
      .filter((k) => k === n || k.from < k.to);
  }

  /** can `n` go somewhere else with its whole word? Not where the word goes on outside the list: the `*` of `[a, *\/b]` is in no block */
  function isWhole(n: BNode): boolean {
    if (!isPlain(host.slotOf(n))) return true;
    const word = wordOf(n);
    const last = word[word.length - 1];
    return !cutsWord(word[0].from, word[0]) && !cutsWord(last.to, last);
  }

  /** is the gap `index` of `slot` in no word? (A block is written right before the one after the gap, or after the last) */
  function isClear(slot: Slot, index: number): boolean {
    const { nodes } = slot;
    if (!isPlain(slot)) return true;
    const next = nodes.slice(index).find((n) => n.from < n.to);
    if (next) return !cutsWord(next.from, next);
    const last = nodes.filter((n) => n.from < n.to).pop();
    return !last || !cutsWord(last.to, last);
  }

  /**
   * The gap `index` of `slot`, or where that is in the middle of a word the nearest gap that is not: the one after the word, unless the word goes on
   * there past the end of the list, or `before` is asked for
   */
  function clearGap(slot: Slot, index: number, before = false): number {
    const { nodes } = slot;
    if (!isPlain(slot) || !nodes.length) return index;
    // (the pieces on either side of the gap, not counting errors with no text)
    let l = index - 1;
    while (l >= 0 && nodes[l].from === nodes[l].to) l--;
    let r = index;
    while (r < nodes.length && nodes[r].from === nodes[r].to) r++;
    const left = nodes[l] as BNode | undefined;
    const right = nodes[r] as BNode | undefined;
    if (left && right && gluedTo(nodes, l, 1) !== r) return index;
    if (left && !right && !cutsWord(left.to, left)) return index;
    if (right && !left && !cutsWord(right.from, right)) return index;
    const after = right ? endOf(nodes, r, 1) + 1 : index;
    const first = left ? endOf(nodes, l, -1) : index;
    const [near, far] = before ? [first, after] : [after, first];
    return isClear(slot, near) || !isClear(slot, far) ? near : far;
  }

  return { wordOf, isWhole, isClear, clearGap };
}

export type Glue = ReturnType<typeof createGlue>;
