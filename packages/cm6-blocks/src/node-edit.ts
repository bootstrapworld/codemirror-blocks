/*
 * Stage E of doc/experiments/cm6-plain-mode.md: what block mode and structured mode share of the structural edits (delete, cut, copy, paste).
 * The decisions (which text changes, with what spacing, how comments, separators and holes are handled) are the editor's own `removeNodes`,
 * `copyTexts`, `replaceWithTexts`, `pasteTexts` and `pasteText`; these functions are the few lines around them that both modes call. What
 * stays mode-specific is what happens afterwards (block mode focuses a block, structured mode selects a node or puts the caret there).
 */
import type { LezerBlockEditor } from "./lezer-view";
import type { BNode } from "./types";

/** Delete: say what goes, clear the block selection, remove the nodes (comments that go with them stay, as in the old editor) */
export function deleteNodes(ed: LezerBlockEditor, nodes: BNode[]): void {
  ed.say("deleted " + nodes.map((x) => ed.language.describe(x)).join(" and "));
  ed.clearSelection();
  ed.removeNodes(nodes);
}

/** Copy (or the copy half of a cut): the clipboard items, one per node (with its comment), and what is said */
export function copyNodes(
  ed: LezerBlockEditor,
  nodes: BNode[],
  cut: boolean
): string[] {
  const items = ed.copyTexts(nodes);
  ed.say(
    (cut ? "cut " : "copied ") +
      nodes.map((n) => ed.language.describe(n)).join(" and ")
  );
  return items;
}

/**
 * Paste `items` at `anchor`: over it (and through `through`, the last of the selected siblings) when `over`, else after (or `before`) it;
 * several items go in as separate elements of one list. Throws when there is nowhere for them to go.
 */
export function placeTexts(
  ed: LezerBlockEditor,
  anchor: BNode,
  items: string[],
  before: boolean,
  over: boolean,
  through?: BNode
): void {
  if (over) ed.replaceWithTexts(anchor, items, through);
  else if (items.length > 1) ed.pasteTexts(anchor, items, before);
  else ed.pasteText(anchor, items[0], before);
}
