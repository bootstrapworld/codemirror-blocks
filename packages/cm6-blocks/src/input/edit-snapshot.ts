import type { Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { focusedElement } from "../draw/focus";
import type { Renderer } from "../draw/render";
import type { createPlaces, Step } from "../editor/places";
import type { BNode } from "../model/types";

/** what was focused, selected and collapsed before an edit */
export interface Snap {
  /** the id of the focused block, null when the focus was in none */
  id: number | null;
  pos: number;
  place: Step[];
  /** the outermost selected blocks (by id), each with its place */
  sel: { id: number; place: Step[] }[];
  /** the outermost collapsed blocks (by id), each with its place */
  folded: { id: number; place: Step[] }[];
  /** the focus was in a box that is no block's (the pending box of top-level typing): where it was; an edit that removes the box gives the focus to a block there */
  boxPos?: number;
}

/** what the snapshots read from the editor */
export interface EditSnapshotHost {
  renderer: Renderer;
  places: ReturnType<typeof createPlaces>;
  /** the view, once there is one */
  view(): EditorView | undefined;
  /** the editor is destroyed */
  gone(): boolean;
  isBlockMode(): boolean;
  roots(): BNode[];
  byId(id: number): BNode | null;
  parentOf(n: BNode): BNode | null;
  /** where the pending box of top-level typing is, if it is open */
  pendingAt(): number | null;
  /** the edit is a move: it puts the collapsed marks where the blocks went */
  moving(): boolean;
  /** the edit puts the focus where it wants (a removal): the focus must not visit the parent on the way */
  holdFocus(): boolean;
  /** count one focus given back to a block */
  restored(): void;
}

/**
 * What an edit must not lose: before it, `take` notes the focused block, the selected ones and the collapsed ones, each with its place; after it
 * `carryMarks` and `restoreFocus` give the marks and the focus to the blocks that are there now, and `keepFocusInEditor` is the net under both.
 */
export function createEditSnapshots(host: EditSnapshotHost) {
  const { renderer, gone, isBlockMode, byId, parentOf } = host;
  const { placeSteps, resolvePlace, alive, isDrawn, nearestDrawn, deepestAt } =
    host.places;
  /** the outermost nodes of a set: those whose parent is not in it, each with its place */
  function outermost(set: BNode[]): { id: number; place: Step[] }[] {
    const all = new Set(set.map((n) => n.id));
    return set
      .filter((n) => !(parentOf(n) && all.has(parentOf(n)!.id)))
      .map((n) => ({ id: n.id, place: placeSteps(n) }));
  }

  function take(): Snap | null {
    const view = host.view();
    if (!view) return null;
    const active = focusedElement(view.dom);
    const node =
      active && view.contentDOM.contains(active)
        ? renderer.nodeOf(active)
        : null;
    const f = node && alive(node) ? node : null; // (nodeOf answers from the current state: alive is a check of the element's id)
    const boxPos =
      !node && active && view.dom.contains(active) && active !== view.contentDOM
        ? (host.pendingAt() ?? undefined)
        : undefined;
    const sel = renderer.selected().length
      ? outermost(renderer.selected())
      : [];
    const folded = renderer.collapsedNodes().length
      ? outermost(renderer.collapsedNodes())
      : [];
    if (!f && !sel.length && !folded.length && boxPos === undefined)
      return null;
    return {
      id: f ? f.id : null,
      pos: f ? f.from : 0,
      place: f ? placeSteps(f) : [],
      sel,
      folded,
      boxPos,
    };
  }

  /** after an edit: selection and collapsed state follow the blocks an edit replaced */
  function carryMarks(s: Snap | null): void {
    if (!s) return;
    if (host.moving()) s = { ...s, folded: [] }; // (a move puts the collapsed marks where the blocks went)
    const follow = (
      list: Snap["sel"],
      has: (n: BNode) => boolean,
      put: (n: BNode) => void
    ): void => {
      for (const m of list) {
        if (byId(m.id)) continue; // kept
        // (a block inside one that is gone has nowhere to follow: its marks do not land on a neighbour of the gone one)
        if (m.place.length && !byId(m.place[m.place.length - 1].ownerId))
          continue;
        const r = resolvePlace(m.place);
        if (r.node && r.exact && !has(r.node)) put(r.node);
      }
    };
    follow(
      s.sel,
      (n) => renderer.isSelected(n),
      (n) => renderer.setSelected(n, true)
    );
    follow(
      s.folded,
      (n) => renderer.isCollapsed(n),
      (n) => renderer.setCollapsed(n, true)
    );
  }

  /**
   * The last block went while a block had the focus: the focus goes to the editor itself (the text), as in the old editor
   * (`focusAfterUndoOrRedo`: "with no block left to focus, keep keyboard focus in the editor"), not to the page body, where a
   * screen reader user hears the editor vanish. Every way the last block can go ends here: it is a net under the transaction. The same
   * when blocks remain but none is drawn yet (a document replaced while scrolled far down: CodeMirror draws the new one after the update).
   */
  function keepFocusInEditor(s: Snap | null): void {
    const view = host.view();
    if (
      !s ||
      !view ||
      (s.id === null && s.boxPos === undefined) ||
      gone() ||
      !isBlockMode()
    )
      return;
    const doc_ = view.dom.ownerDocument;
    const active = focusedElement(view.dom);
    if (active && active !== doc_.body && view.dom.contains(active)) return;
    if (active && active !== doc_.body && active !== doc_.documentElement)
      return; // (the focus went somewhere on purpose)
    if (host.roots().some((r) => r.kind !== "error" && isDrawn(r))) return;
    view.contentDOM.focus({ preventScroll: true });
  }

  function restoreFocus(s: Snap | null, trs: readonly Transaction[]): void {
    const view = host.view();
    if (!s || !view || gone() || host.holdFocus()) return;
    const active = focusedElement(view.dom);
    if (active && view.contentDOM.contains(active) && renderer.nodeOf(active))
      return;
    if (s.id === null) {
      // the focus was in a box of the editor that is not a block's (the pending box): if the edit took the box away, a block at its place has it now
      if (s.boxPos === undefined || (active && view.dom.contains(active)))
        return;
      let pos = s.boxPos;
      for (const t of trs) pos = t.changes.mapPos(pos, 1);
      const to = nearestDrawn(deepestAt(pos));
      if (!to || to.kind === "program") return;
      host.restored();
      renderer.element(to).focus();
      return;
    }
    let target: BNode | null;
    const kept = byId(s.id);
    if (kept) target = kept;
    else {
      target = resolvePlace(s.place).node;
      if (!target) {
        let pos = s.pos;
        for (const t of trs) pos = t.changes.mapPos(pos, 1);
        target = deepestAt(pos);
      }
    }
    target = nearestDrawn(target);
    if (!target || target.kind === "program") return;
    host.restored();
    renderer.element(target).focus();
  }
  return { take, carryMarks, restoreFocus, keepFocusInEditor };
}
