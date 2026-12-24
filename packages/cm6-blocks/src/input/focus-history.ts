import { invertedEffects } from "@codemirror/commands";
import { StateEffect, type Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { focusedElement } from "../draw/focus";
import type { Renderer } from "../draw/render";
import type { createPlaces, PathStep } from "../editor/places";
import type { BNode } from "../model/types";

/** what the focus history reads from the editor */
export interface FocusHistoryHost {
  renderer: Renderer;
  places: ReturnType<typeof createPlaces>;
  /** the view, once there is one */
  view(): EditorView | undefined;
  /** the editor is destroyed */
  gone(): boolean;
  isBlockMode(): boolean;
  /** the block that an edit would give the focus, while the focus is left where it is (`leaveFocus`); else null */
  leftAt(): BNode | null;
  /** count one focus given back to a block */
  restored(): void;
}

/** the focus around one edit: where it was before (an undo goes back to it) and, once the page settles, where the edit left it (a redo) */
interface FocusCell {
  seq: number;
  before: PathStep[] | null;
  after: PathStep[] | null;
}

/**
 * Focus and history. The old editor stores with each history item the block that had focus before the edit and the one that had it after
 * (`actionFocus`, `commitChanges.ts`); an undo focuses the first, a redo the second (`focusAfterUndoOrRedo`). Here CodeMirror's own history
 * keeps it: an edit's inverse carries an effect that holds the path of the focused block (`invertedEffects`), so the undo transaction brings
 * the focus the edit started from, and the redo item made from it the focus the undo started from (what the edit left). No stacks of ours
 * to keep in step: the history merges, drops and clears the effects with its items. A block is stored as a path (slot name and index at
 * each level from the program), which means the same block in the same text, whatever the objects are by then.
 */
export function createFocusHistory(host: FocusHistoryHost) {
  const { renderer, gone, isBlockMode } = host;
  const { pathOf, resolvePath, nearestDrawn } = host.places;
  const focusCellEffect = StateEffect.define<FocusCell>();
  let cellSeq = 0;
  let pending: FocusCell[] = [];
  function focusedPath(): PathStep[] | null {
    const view = host.view();
    if (!view) return null;
    const active = focusedElement(view.dom);
    const node =
      host.leftAt() ??
      (active && view.contentDOM.contains(active)
        ? renderer.nodeOf(active)
        : null);
    return node ? pathOf(node) : null;
  }
  /** the next key or touch, or a microtask after the edit, settles which block the edit left focused: read it then, not while the edit is going */
  function settle(): void {
    if (!pending.length) return;
    const at = focusedPath();
    for (const c of pending) c.after = at;
    pending = [];
  }
  /**
   * An edit's inverse holds a cell with the focus the edit started from (the page's focus, read while the edit is being made: the DOM is
   * not drawn yet); the undo transaction carries it, and the redo item made from that one carries the same cell.
   */
  const extension = invertedEffects.of((tr) => {
    if (!tr.docChanged || !host.view() || gone()) return [];
    if (tr.isUserEvent("undo") || tr.isUserEvent("redo"))
      return tr.effects
        .filter((e) => e.is(focusCellEffect))
        .map((e) => focusCellEffect.of(e.value));
    const cell: FocusCell = {
      seq: ++cellSeq,
      before: focusedPath(),
      after: null,
    };
    pending.push(cell);
    return [focusCellEffect.of(cell)];
  });
  /**
   * The path an undo or redo transaction goes to, or undefined: an undo the "before" of the first edit of the item, a redo the "after" of
   * the last (a run of typing that CodeMirror merges into one item keeps the first "before" and the last "after").
   */
  function targetOf(
    trs: readonly Transaction[]
  ): PathStep[] | null | undefined {
    let target: PathStep[] | null | undefined;
    for (const t of trs) {
      const undo = t.isUserEvent("undo");
      if (!t.docChanged || !(undo || t.isUserEvent("redo"))) continue;
      let pick: FocusCell | null = null;
      for (const e of t.effects)
        if (e.is(focusCellEffect)) {
          const c = e.value;
          if (!pick || (undo ? c.seq < pick.seq : c.seq > pick.seq)) pick = c;
        }
      if (pick) target = undo ? pick.before : pick.after;
    }
    return target;
  }
  /** an undo or redo puts focus on the block its history item remembers (when it is in the new text); false when there is none to go to */
  function focus(path: PathStep[] | null | undefined): boolean {
    const view = host.view();
    if (!path || !view || gone() || !isBlockMode()) return false;
    const found = resolvePath(path);
    const target = found && nearestDrawn(found);
    if (!target || target.kind === "program") return false;
    const el = renderer.element(target);
    if (focusedElement(view.dom) !== el) {
      host.restored();
      el.focus();
    }
    return true;
  }
  return {
    /** the editor extension that puts the cells into the history */
    extension,
    settle,
    /** after an edit: read the focus it leaves in a microtask, unless a key or touch comes first */
    settleSoon(): void {
      if (pending.length) queueMicrotask(settle);
    },
    targetOf,
    focus,
  };
}
