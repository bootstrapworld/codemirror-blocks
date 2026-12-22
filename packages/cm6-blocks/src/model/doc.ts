/* Going through the blocks of a tree. */
import type { BNode } from "./types";

/** `fn` on the node and all its descendants, parents first, in text order. */
export function walk(node: BNode, fn: (n: BNode) => void): void {
  fn(node);
  for (const slot of node.slots) for (const n of slot.nodes) walk(n, fn);
}

/** the blocks right inside `n`, slot after slot */
export const kids = (n: BNode): BNode[] => n.slots.flatMap((s) => s.nodes);

/** can `n` be focused, selected and found: not a piece of text that did not parse */
export const drawable = (n: BNode): boolean =>
  n.kind !== "error" && n.kind !== "program";
