import type { EditorInternals } from "../editor/internals";
import { isOpenBody, moveNodesBy, type MoveInfo } from "./node-edit";
import { refuseWhenDamaged, runGuarded } from "./edit-guard";
import type { BNode } from "../model/types";
import {
  extendTarget,
  outermost,
  siblingsAcross,
  siblingSpan,
  type EyeHost,
} from "./eye-siblings";
import type { SoundEvent } from "../feedback/sound";

const kids = (n: BNode): BNode[] => n.slots.flatMap((s) => s.nodes);
const drawable = (n: BNode): boolean =>
  n.kind !== "error" && n.kind !== "program";

/** what selection by structure needs from the interaction layer */
export interface StructureSelectionHost {
  ed: EditorInternals;
  /** a comment drawn only as its block's popup */
  hid(n: BNode): boolean;
  focusSoon(n: BNode): void;
  /** beep and say why */
  refuse(event: SoundEvent, why: string): void;
}

/**
 * Selection by structure: grow, shrink and extend the selection, select the siblings around a block, and move the selected blocks up or
 * down among the siblings the eye sees. The selection is the set of block ids, as Space makes it.
 */
export function createStructureSelection(host: StructureSelectionHost) {
  const { ed, hid, focusSoon, refuse } = host;
  const { view, renderer } = ed;
  const shown = (n: BNode): boolean => drawable(n) && !hid(n);
  const inside = (n: BNode, anc: BNode): boolean => {
    for (let p: BNode | null = n; p; p = p.parent) if (p === anc) return true;
    return false;
  };
  const flat = (n: BNode): BNode[] => [
    n,
    ...kids(n)
      .filter((c) => c.kind !== "error")
      .flatMap(flat),
  ];
  /** select exactly these blocks, and what is inside them (one change) */
  const selectOnly = (nodes: BNode[]): void =>
    renderer.replaceSelection(nodes.flatMap(flat));
  /** the selected blocks, or the focused one when none is */
  const currentSelection = (n: BNode): BNode[] => {
    const sel = ed.selectedBlocks();
    return sel.length ? sel : [n];
  };
  const selectionKey = (): string =>
    ed
      .selectedBlocks()
      .map((b) => b.id)
      .join(",");
  /** the selections Alt-= grew from (Alt-- restores the last exactly); valid while the selection is what the last grow / shrink left */
  const growHistory = {
    stack: [] as number[][],
    at: "",
    push(prev: number[], now: string): void {
      this.stack.push(prev);
      this.at = now;
    },
    pop(now: string): number[] | null {
      if (!this.stack.length || this.at !== now) return null;
      return this.stack.pop()!;
    },
    clear(): void {
      this.stack = [];
    },
  };
  /** the siblings the eye sees (eye-siblings.ts), in this editor's blocks */
  const eye: EyeHost = {
    parentOf: (n) => n.parent,
    rangeOf: (n) => ({ from: n.from, to: n.to }),
    attached: hid,
    roots: () => ed.roots(),
    slice: (a, b) => view.state.sliceDoc(a, b),
    hidden: (n) => !drawable(n),
  };
  /** the outermost of the selected blocks (or the focused one), as a run of the siblings the eye sees: the list and the indices i..j; or why not */
  function runOf(n: BNode): { list: BNode[]; i: number; j: number } | string {
    const all = currentSelection(n);
    const cur = all
      .filter((c) => !all.some((o) => o !== c && inside(c, o)))
      .map((c) => outermost(eye, c));
    const list = siblingsAcross(eye, cur[0]);
    const idx = cur.map((c) => list.indexOf(c));
    if (idx.some((i) => i < 0)) return "The selection is not made of siblings";
    return { list, i: Math.min(...idx), j: Math.max(...idx) };
  }
  /** add the next (or previous) sibling the eye sees (across slots, within the brackets) to the selection; says why when it cannot */
  function extendBy(n: BNode, dir: 1 | -1): void {
    const run = runOf(n);
    if (typeof run === "string") return refuse("select-refused", run);
    const { list, i, j } = run;
    const add = extendTarget(eye, list, i, j, dir);
    if (typeof add === "string") return refuse("select-refused", add);
    const all = currentSelection(n);
    const cur = all.filter((c) => !all.some((o) => o !== c && inside(c, o)));
    selectOnly([...cur, add]);
  }
  /** all the siblings the eye sees between the same brackets as the focused block */
  function selectAround(n: BNode): void {
    const run = runOf(n);
    if (typeof run === "string") return refuse("select-refused", run);
    const { list, i, j } = run;
    if (list.length === 1)
      return refuse(
        "select-refused",
        "No siblings: this node is the only one here"
      );
    const [a, b] = siblingSpan(eye, list, i, j);
    if (a === b)
      return refuse(
        "select-refused",
        "No siblings inside these brackets: this node is the only one here"
      );
    if (a === i && b === j && ed.selectedBlocks().length)
      return refuse("select-refused", "The siblings are selected already");
    selectOnly(list.slice(a, b + 1));
  }
  /** the block that has exactly this range now (after a swap rewrote the text) */
  function blockAtRange(from: number, to: number): BNode | null {
    let c: BNode | undefined = ed
      .roots()
      .find((r) => r.from <= from && r.to >= to);
    while (c) {
      if (c.from === from && c.to === to) return c;
      c = kids(c).find((k) => k.from <= from && k.to >= to);
    }
    return null;
  }
  /** Alt-PageUp / Alt-PageDown: the selected blocks (the outermost of them), or the focused one, one place up or down among the siblings the eye sees (the text swaps across slots); a move that leaves more parse errors is taken back; the focus stays on the moved block */
  function moveSelected(n: BNode, dir: 1 | -1): void {
    if (refuseWhenDamaged(view.state, ed, "drop-refused")) return;
    const all = currentSelection(n);
    const cur = all
      .filter((c) => !all.some((o) => o !== c && inside(c, o)))
      .sort((a, b) => a.from - b.from);
    const info: MoveInfo = {
      slotOf: (x) => ed.slotOfNode(x),
      attached: (x) => ed.isAttachedComment(x),
      range: (x) => ({ from: x.from, to: x.to }),
      between: (a, b) => view.state.sliceDoc(a, b),
      eye,
      openBody: (x) => isOpenBody(ed.options.table, x),
    };
    const ids = cur.map((c) => c.id);
    const keep = n.id;
    const wasSelected = ed.selectedBlocks().length > 0;
    const ranges = cur.map((c) => ({ from: c.from, to: c.to }));
    const focusFrom = n.from - cur[0].from;
    const focusLen = n.to - n.from;
    let moved = null as { shift: number | null } | null;
    let threw: unknown = null;
    const stayed = runGuarded(
      view,
      (st) => ed.errorCount(st),
      () => {
        try {
          moved = moveNodesBy(ed, info, cur, dir);
        } catch (e) {
          threw = e;
        }
      }
    );
    if (threw) {
      refuse(
        "drop-refused",
        threw instanceof Error ? threw.message : "Cannot move"
      );
      return;
    }
    if (!moved) return;
    if (!stayed) {
      refuse("paste-refused", "That would leave text that does not parse");
      return;
    }
    ed.say(dir < 0 ? "Moved up" : "Moved down");
    if (moved.shift !== null) {
      const sh = moved.shift;
      const now = ranges
        .map((r) => blockAtRange(r.from + sh, r.to + sh))
        .filter((b): b is BNode => !!b);
      if (now.length) {
        if (wasSelected) selectOnly(now);
        const f = blockAtRange(
          ranges[0].from + sh + focusFrom,
          ranges[0].from + sh + focusFrom + focusLen
        );
        focusSoon(f ?? now[0]);
      }
      return;
    }
    const now = ed.doc.byId.get(keep) ?? ed.doc.byId.get(ids[ids.length - 1]);
    if (now) focusSoon(now);
  }
  return {
    currentSelection,
    extendBy,
    growHistory,
    inside,
    moveSelected,
    selectAround,
    selectOnly,
    selectionKey,
    /** a block that is drawn as a block of its own (not an attached comment) */
    shown,
  };
}
