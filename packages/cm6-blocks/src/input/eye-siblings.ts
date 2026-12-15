/**
 * The siblings the eye sees, for both modes: all the children of a node's owner, across its slots (a call's function and arguments, a
 * definition's name, parameters and body), in text order, looking through wrapper nodes that have the very same range as their only child, and
 * never joined across a bracket. Extend, select siblings and move all read the tree through this one function; each mode says how it reads nodes.
 */
import type { BNode } from "../model/types";

/** how a mode reads its nodes (structured mode asks its state's tree, block mode's nodes carry their ranges) */
export interface EyeHost {
  parentOf(n: BNode): BNode | null;
  rangeOf(n: BNode): { from: number; to: number } | null;
  /** a comment that goes with a node (never a sibling of its own) */
  attached(n: BNode): boolean;
  roots(): readonly BNode[];
  /** the text between two offsets */
  slice(from: number, to: number): string;
  /** a node the mode does not show (a sibling only when it is shown); absent: all */
  hidden?(n: BNode): boolean;
}

const isProgram = (n: BNode | null): boolean => !n || n.kind === "program";

/** the outermost ancestor-or-self of the very same range (a wrapper and its only child are one node to the eye) */
export function outermost(h: EyeHost, n: BNode): BNode {
  const r = h.rangeOf(n);
  let m = n;
  for (;;) {
    const p = h.parentOf(m);
    if (!p || isProgram(p) || !r) return m;
    const pr = h.rangeOf(p);
    if (!pr || pr.from !== r.from || pr.to !== r.to) return m;
    m = p;
  }
}

/** the siblings the eye sees of `n`: all the children of its owner, across its slots, in text order; the roots at the top */
export function siblingsAcross(h: EyeHost, n: BNode): BNode[] {
  const top = outermost(h, n);
  const p = h.parentOf(top);
  const all =
    p && !isProgram(p) ? p.slots.flatMap((sl) => sl.nodes) : [...h.roots()];
  return all
    .filter(
      (m) =>
        m.kind !== "error" && !h.attached(m) && !h.hidden?.(m) && h.rangeOf(m)
    )
    .sort((x, y) => (h.rangeOf(x)?.from ?? 0) - (h.rangeOf(y)?.from ?? 0));
}

/** can two neighbouring siblings be taken together: no bracket between them (`square x) (* x x)` would be half a form) */
export function joined(h: EyeHost, a: BNode, b: BNode): boolean {
  const ra = h.rangeOf(a);
  const rb = h.rangeOf(b);
  return !!ra && !!rb && !/[()[\]{}]/.test(h.slice(ra.to, rb.from));
}

/** the sibling to add when the run i..j of `list` is extended (dir 1: after it, -1: before it), or why not */
export function extendTarget(
  h: EyeHost,
  list: BNode[],
  i: number,
  j: number,
  dir: 1 | -1
): BNode | string {
  const word = dir === 1 ? "next" : "previous";
  if (list.length === 1)
    return `No ${word} sibling: this node is the only one here`;
  if (dir === 1 ? j + 1 >= list.length : i === 0)
    return `No ${word} sibling: this is the ${dir === 1 ? "last" : "first"} one`;
  const a = dir === 1 ? list[j] : list[i - 1];
  const b = dir === 1 ? list[j + 1] : list[i];
  if (!joined(h, a, b))
    return dir === 1
      ? "No next sibling inside these brackets: the next one is past the closing bracket"
      : "No previous sibling inside these brackets: the previous one is before the opening bracket";
  return dir === 1 ? list[j + 1] : list[i - 1];
}

/** the run a..b of `list` that select-siblings takes around the run i..j: all those between the same brackets */
export function siblingSpan(
  h: EyeHost,
  list: BNode[],
  i: number,
  j: number
): [number, number] {
  let a = i;
  let b = j;
  while (a > 0 && joined(h, list[a - 1], list[a])) a--;
  while (b + 1 < list.length && joined(h, list[b], list[b + 1])) b++;
  return [a, b];
}
