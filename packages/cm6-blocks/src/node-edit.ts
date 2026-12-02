/*
 * Stage E of doc/experiments/cm6-plain-mode.md: what block mode and structured mode share of the structural edits (delete, cut, copy, paste).
 * The decisions (which text changes, with what spacing, how comments, separators and holes are handled) are the editor's own `removeNodes`,
 * `copyTexts`, `replaceWithTexts`, `pasteTexts` and `pasteText`; these functions are the few lines around them that both modes call. What
 * stays mode-specific is what happens afterwards (block mode focuses a block, structured mode selects a node or puts the caret there).
 */
import type { LezerBlockEditor } from "./lezer-view";
import type { BNode, Slot } from "./types";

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

/** what the move needs to know about the nodes, from whichever tree the mode reads (block mode's nodes carry their ranges, structured mode's are asked) */
export interface MoveInfo {
  slotOf(n: BNode): Slot | null;
  attached(n: BNode): boolean;
  range(n: BNode): { from: number; to: number } | null;
  /** the text between two offsets */
  between(from: number, to: number): string;
}

/**
 * The units of a slot: a node with the comments that go with it (a comment on a line of its own above it, one after it on its line).
 * Moving a node moves its units' neighbours over whole units, so a comment is never parted from its node.
 */
function units(
  info: MoveInfo,
  nodes: readonly BNode[]
): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let pending: number | null = null;
  nodes.forEach((n, i) => {
    if (info.attached(n)) {
      const prev = out[out.length - 1];
      const pr = prev ? info.range(nodes[prev.end]) : null;
      const r = info.range(n);
      if (
        prev &&
        pr &&
        r &&
        prev.end === i - 1 &&
        pr.to <= r.from &&
        !info.between(pr.to, r.from).includes("\n")
      )
        prev.end = i; // (after its node on its line)
      else if (pending === null) pending = i; // (above its node)
      return;
    }
    out.push({ start: pending ?? i, end: i });
    pending = null;
  });
  return out;
}

/** where moving `nodes` (siblings of one slot) one unit up (dir -1) or down (dir 1) puts them: the target gap, or the reason it cannot be done */
export function planMove(
  info: MoveInfo,
  nodes: BNode[],
  dir: 1 | -1
): { slot: Slot; index: number } | string {
  const slot = info.slotOf(nodes[0]);
  if (!slot) return "This node cannot be moved";
  if (nodes.some((n) => info.slotOf(n) !== slot))
    return "Select siblings of one list to move them";
  if (slot.pieces || slot.kind === "one")
    return "Cannot move: this node has no siblings in its list";
  const us = units(info, slot.nodes);
  const idx = (n: BNode): number => slot.nodes.indexOf(n);
  const a = us.findIndex(
    (u) => u.start <= idx(nodes[0]) && idx(nodes[0]) <= u.end
  );
  const last = idx(nodes[nodes.length - 1]);
  const b = us.findIndex((u) => u.start <= last && last <= u.end);
  if (a < 0 || b < 0) return "This node cannot be moved";
  if (dir < 0)
    return a > 0
      ? { slot, index: us[a - 1].start }
      : "Already first: nothing before it to move past";
  return b + 1 < us.length
    ? { slot, index: us[b + 1].end + 1 }
    : "Already last: nothing after it to move past";
}

/**
 * Move `nodes` one place up or down among their siblings: the text change is the editor's `moveNodes` (drag uses it too). When it cannot, it
 * beeps and says why. Returns whether it moved; the "Moved up" / "Moved down" and what is selected or focused afterwards are the caller's.
 */
export function moveNodesBy(
  ed: LezerBlockEditor,
  info: MoveInfo,
  nodes: BNode[],
  dir: 1 | -1
): boolean {
  const target = planMove(info, nodes, dir);
  if (typeof target === "string") {
    ed.sound("beep", "drop-refused");
    ed.say(target);
    return false;
  }
  ed.moveNodes(nodes, target);
  return true;
}
