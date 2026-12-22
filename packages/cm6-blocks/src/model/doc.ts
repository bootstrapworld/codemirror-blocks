/* Going through the blocks of a tree. */
import type { BNode } from "./types";

/** `fn` on the node and all its descendants, parents first, in text order. */
export function walk(node: BNode, fn: (n: BNode) => void): void {
  fn(node);
  for (const slot of node.slots) for (const n of slot.nodes) walk(n, fn);
}
