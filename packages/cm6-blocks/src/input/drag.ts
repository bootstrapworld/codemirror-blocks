import { createAutoScroll } from "./autoscroll";
import type { EditorInternals } from "../editor/internals";
import { dropLineAt } from "../draw/drop-line";
import { elementAt, focusedElement, treesOf } from "../draw/focus";
import { injectDropTarget } from "../draw/sheets";
import { refuseWhenDamaged } from "./edit-guard";
import { STAYS } from "./node-edit";
import { rootOf } from "../model/node";
import type { BNode, Slot } from "../model/types";
import type { SoundEvent } from "../feedback/sound";

/** what drag and drop needs from the interaction layer */
export interface DragHost {
  ed: EditorInternals;
  beep(event: SoundEvent): void;
  /** write the open edit box's text (a drag starts from the tree as it is after that) */
  commitOpen(): void;
}

/**
 * Drag and drop with pointer events (mouse, finger, pen): a block (or the selected blocks) dragged to a gap, a blank, bare whitespace or
 * the trash can; a template dragged in from a toolbar; the ghost that follows the pointer, the drop line, the marked holes and the
 * auto-scroll near the edges. A finger drags after a long press. The click that ends a drag is swallowed.
 */
export function createDrag(host: DragHost) {
  const { ed, beep } = host;
  const { view, renderer } = ed;
  const dom = view.dom;
  const doc = dom.ownerDocument;

  type Target =
    | { slot: Slot; index: number }
    | { blank: BNode }
    /** bare whitespace between or around the top-level blocks: the block goes exactly at this position (as in the old editor) */
    | { at: number };
  /** the trash can: an element of the page (class `TrashCan`, outside the editor) that takes the dragged blocks away */
  type Trash = { trash: Element };
  type AnyTarget = Target | Trash;
  interface Drag {
    /** the dragged block (its id: an edit during the drag can copy the block, or take it away) */
    nodeId: number;
    /** what moves: the selected blocks when the dragged one is selected, else just it (ids) */
    group: number[];
    x: number;
    y: number;
    on: boolean;
    mark: Element | null;
    /** a finger: the drag starts after a long press (a quick swipe scrolls the page) */
    touch: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    /** the picture that follows the pointer (a copy of the block, as the old editor's drag preview) */
    ghost?: HTMLElement | null;
    /** where in the block the pointer took hold of it */
    grab?: { dx: number; dy: number };
  }
  /** a block of the current state by its id (null: gone) */
  const nodeNow = (id: number): BNode | null => ed.doc.byId.get(id) ?? null;
  const nodesOf = (ids: number[]): BNode[] =>
    ids.flatMap((id) => nodeNow(id) ?? []);
  const LONG_PRESS_MS = 350;
  let pressedFocused = false;
  let drag: Drag | null = null;
  let swallowClick = false;

  /** how far (x, y) is from the box of `el` */
  function distance(el: Element, x: number, y: number): number {
    const r = el.getBoundingClientRect();
    return Math.hypot(
      Math.max(r.left - x, 0, x - r.right),
      Math.max(r.top - y, 0, y - r.bottom)
    );
  }

  /**
   * The gap at (x, y): of those in `under` (the elements there, topmost first) whose list can take a block, the nearest. During a drag a gap takes
   * the pointer around its box too, so two gaps side by side (the empty parameters and return type of `fun f(): …`) lie over each other. Some
   * lists take no block (the condition of a Python `else`).
   */
  function openGap(
    under: readonly Element[],
    x: number,
    y: number
  ): { target: AnyTarget; mark: Element } | null {
    let best: { target: AnyTarget; mark: Element } | null = null;
    let least = Infinity;
    for (const el of under) {
      const mark = el.closest(".blocks-gap");
      const gap = mark && renderer.gapOf(mark);
      if (!gap || !ed.hasPlace(gap.slot)) continue;
      const far = distance(mark, x, y);
      if (far < least) [best, least] = [{ target: gap, mark }, far];
    }
    return best;
  }

  /** what a drop at (x, y) would mean: a gap, a blank or a value, or bare whitespace; anything else (a compound block outside its gaps, even a top-level one) is not a target, as in the old editor */
  function targetAt(
    x: number,
    y: number,
    nodeId: number | null
  ): { target: AnyTarget; mark: Element | null } | null {
    const el = elementAt(dom, x, y);
    const can = el?.closest(".TrashCan");
    if (can) return { target: { trash: can }, mark: can };
    if (!el || !dom.contains(el)) return null;
    const gap = renderer.gapOf(el);
    if (gap && gap.slot.pieces) return null;
    if (gap) {
      const tree = dom.getRootNode() as Document | ShadowRoot;
      return openGap([el, ...(tree.elementsFromPoint?.(x, y) ?? [])], x, y);
    }
    const hit = renderer.nodeOf(el);
    if (!hit) {
      // not over any block: bare whitespace of the editor, a drop there writes the block at that spot (edited: the old editor's drop on whitespace)
      // (CodeMirror can throw here while its page and its viewport disagree for a moment: no target then, as for a point off the page)
      let pos: number | null;
      try {
        pos = ed.view.posAtCoords({ x, y }, false);
      } catch (_) {
        return null;
      }
      return pos != null && ed.isWhitespaceAt(pos)
        ? { target: { at: pos }, mark: null }
        : null;
    }
    if (ed.isBlank(hit) && hit.id !== nodeId)
      return { target: { blank: hit }, mark: renderer.element(hit) };
    const root = rootOf(hit);
    // (edited: the edge zones of top-level blocks are gone, the old editor has none) a drop on a value inside a top-level block replaces it: in the old editor only the nodes that are "normally editable" (a literal, a blank) are drop targets, a compound block is not
    if (
      hit !== root &&
      hit.id !== nodeId &&
      hit.slots.length === 0 &&
      hit.kind !== "comment" &&
      !(nodeId !== null && isInside(hit, nodeId))
    )
      return { target: { blank: hit }, mark: renderer.element(hit) };
    return null;
  }
  const isInside = (n: BNode, of: number): boolean => {
    for (let c: BNode | null = n; c; c = c.parent) if (c.id === of) return true;
    return false;
  };
  /** where a drop went, for the log: a gap (the slot and index) or a hole (its place) */
  const describeTarget = (t: AnyTarget): Record<string, unknown> =>
    "trash" in t
      ? { trash: true }
      : "blank" in t
        ? { blank: { from: t.blank.from, to: t.blank.to } }
        : "at" in t
          ? { at: t.at }
          : {
              slot: t.slot.name,
              owner: { kind: t.slot.owner.kind, from: t.slot.owner.from },
              index: t.index,
            };
  /** a drag let go over the editor but not over a place that takes it (the old editor beeps there; let go elsewhere, it does nothing) */
  const overEditor = (e: PointerEvent): boolean => {
    const el = elementAt(dom, e.clientX, e.clientY);
    return !!el && dom.contains(el);
  };
  /** a block drag let go outside the editor: the page's `onDropOutside` gets the blocks' source text (a copy: the blocks stay) */
  function dropOutside(d: Drag, e: PointerEvent): void {
    const take = ed.options.onDropOutside;
    if (!take) return;
    const nodes = nodesOf(d.group).sort((a, b) => a.from - b.from);
    if (!nodes.length) return;
    const text = nodes
      .map((n) => view.state.doc.sliceString(n.from, n.to))
      .join("\n");
    take({ text, x: e.clientX, y: e.clientY, event: e });
  }
  /* a template dragged out of the toolbar: the same targets (gaps, blanks, whitespace), the same marks; the block is made where it is let go */
  interface TDrag {
    name: string;
    x: number;
    y: number;
    on: boolean;
    mark: Element | null;
    id: number;
    touch: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    ghost: HTMLElement | null;
    cx: number;
    cy: number;
  }
  let tdrag: TDrag | null = null;
  /** the window's corner, as the picture that follows the pointer measures from it (see `showGhost`) */
  let corner = { x: 0, y: 0 };
  /**
   * Put the picture that follows the pointer in the page: in its body, or for an editor in a shadow root in that root, which has the styles.
   * There it is a popover, which the browser draws over the whole page: a component may have a transform around it (`position: fixed` measures
   * from that and not from the window) and may hide what runs out of it. Where the browser has no popovers, only the first is made up for.
   */
  function showGhost(ghost: HTMLElement): void {
    const root = dom.getRootNode();
    corner = { x: 0, y: 0 };
    if ("host" in root) {
      if (dom.isConnected && ghost.showPopover) {
        root.appendChild(ghost);
        ghost.popover = "manual";
        ghost.showPopover();
        return;
      }
      const probe = doc.createElement("div");
      probe.style.cssText = "position: fixed; left: 0; top: 0";
      root.appendChild(probe);
      const { left, top } = probe.getBoundingClientRect();
      corner = { x: left, y: top };
      probe.remove();
      root.appendChild(ghost);
    } else (doc.body ?? dom).appendChild(ghost);
  }
  function placeGhost(ghost: HTMLElement, x: number, y: number): void {
    ghost.style.left = `${x - corner.x}px`;
    ghost.style.top = `${y - corner.y}px`;
  }
  /** a small label that follows the pointer, above a finger (so that the finger does not hide it); it takes no pointer events, so it never swallows `elementFromPoint` */
  function moveGhost(d: TDrag): void {
    if (!d.ghost) return;
    placeGhost(d.ghost, d.cx + (d.touch ? 0 : 14), d.cy + (d.touch ? -52 : 14));
  }
  // the holes that are marked (remembered, not looked up: an element that CodeMirror took out of the page during the drag (a scroll, a collapse) is kept by the renderer and drawn again later, and must not come back marked)
  const holeMarked = new Set<Element>();
  /** while a finger drags: the holes (what a drop can replace) get a class, so that they can grow to a finger-sized target (a language's hole is a literal that says `...`, not a kind of its own) */
  function markHoles(on: boolean): void {
    if (!on) {
      for (const el of Array.from(dom.querySelectorAll(".blocks-hole")))
        el.classList.remove("blocks-hole");
      for (const el of holeMarked) el.classList.remove("blocks-hole");
      holeMarked.clear();
      return;
    }
    // (only what is drawn: CodeMirror draws the viewport, so the walk is over the elements that exist now; auto-scroll calls this again as blocks come into view)
    for (const el of Array.from(dom.querySelectorAll(".blocks-node"))) {
      const n = renderer.nodeOf(el);
      if (
        n &&
        renderer.has(n) &&
        renderer.element(n) === el &&
        n.slots.length === 0 &&
        n.kind !== "error" &&
        ed.isBlank(n)
      ) {
        el.classList.add("blocks-hole");
        holeMarked.add(el);
      }
    }
  }
  /*
   * Auto-scroll (the old editor has none). While a drag is on, a pointer within 40 px of an edge of the editor's scroller moves it;
   * after every frame the drop target under the pointer is found again, and what a drag marks on DOM that was made after it began (holes,
   * the dragged blocks) is marked again.
   */
  const pointer = { x: 0, y: 0 };
  const auto = createAutoScroll({
    scroller: () => ed.view.scrollDOM,
    onFrame: () => {
      if (drag?.on) {
        if (drag.touch) markHoles(true);
        for (const g of drag.group)
          renderer.elementOf(g)?.classList.add("blocks-drag-source");
        retarget(drag, pointer.x, pointer.y);
      } else if (tdrag?.on) {
        if (tdrag.touch) markHoles(true);
        retarget(tdrag, pointer.x, pointer.y);
      }
    },
  });
  /**
   * The drop caret of a drop on bare whitespace: a thin caret that says where the block will go, out of the flow (absolute, in the editor's
   * box), no pointer events, gone when the drag ends. The write puts the block on a line of its own (see `dropLineAt`):
   * - "above" the text of a line, or on a blank line: at the left edge of that line;
   * - after the text of a line, with the pointer beside that line: at the END of that line, where the pointer is (it stood at the start of
   *   the line below, which read as one line too low);
   * - after the text of a line, with the pointer under all of it: at the left edge, under the line.
   */
  let dropLine: HTMLElement | null = null;
  function showDropLine(at: number | null, y = 0): void {
    if (at == null) {
      dropLine?.remove();
      dropLine = null;
      return;
    }
    const d = ed.view.state.doc;
    const c = ed.view.coordsAtPos(at);
    const s = c && ed.view.coordsAtPos(d.lineAt(at).from);
    if (!c || !s) return showDropLine(null);
    let where: string = dropLineAt(d.toString(), at);
    // (the side before `at`: the right edge of the block that ends there, not the start of what follows)
    const end = where === "below" ? ed.view.coordsAtPos(at, -1) : null;
    if (end && y <= end.bottom) where = "after";
    const box = where === "after" ? end! : c;
    // (2px into the right margin a top-level block has, core.css: flush against its border the caret could not be seen)
    const left = where === "after" ? box.right + 2 : s.left;
    const lineH = Math.max(box.bottom - box.top, 8);
    const top = where === "below" ? box.bottom : box.top;
    // (CodeMirror's own drop cursor, `cm-dropCursor` (its extension `dropCursor()`): the same class, in the scroller, placed the way its
    // `readPos` does, so that the caret looks like any CodeMirror caret, theme and all; only the place is ours)
    const scroller = ed.view.scrollDOM;
    const outer = scroller.getBoundingClientRect();
    if (!dropLine) {
      dropLine = doc.createElement("div");
      dropLine.className = "cm-dropCursor";
      dropLine.setAttribute("aria-hidden", "true");
      scroller.appendChild(dropLine);
    }
    const { scaleX, scaleY } = ed.view;
    dropLine.dataset.where = where;
    dropLine.style.left = `${(left - outer.left + scroller.scrollLeft * scaleX) / scaleX}px`;
    dropLine.style.top = `${(top - outer.top + scroller.scrollTop * scaleY) / scaleY}px`;
    dropLine.style.height = `${lineH / scaleY}px`;
  }
  function retarget(d: { mark: Element | null }, x: number, y: number): void {
    const hit = targetAt(x, y, drag?.on ? drag.nodeId : null);
    showDropLine(hit && "at" in hit.target ? hit.target.at : null, y);
    if (hit?.mark !== d.mark) {
      d.mark?.classList.remove("blocks-drop-target", "blocks-drop-replace");
      hit?.mark?.classList.add("blocks-drop-target");
      if (hit && "trash" in hit.target) injectDropTarget(hit.target.trash, dom);
      // (a value or hole that the drop would replace: its own colour, as in the old editor)
      if (hit && "blank" in hit.target)
        hit.mark?.classList.add("blocks-drop-replace");
    }
    d.mark = hit?.mark ?? null;
  }
  /** Escape cancels a drag in progress (nothing is written; the click that the let-go would make is swallowed) */
  const onEscape = (e: KeyboardEvent): void => {
    if (e.key !== "Escape" || !((drag && drag.on) || (tdrag && tdrag.on)))
      return;
    e.preventDefault();
    e.stopPropagation();
    const stop = (ev: Event): void => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    doc.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => doc.removeEventListener("click", stop, true), 300);
    clearDrag();
    tdone();
  };
  doc.addEventListener("keydown", onEscape, true);
  function tbegin(d: TDrag): void {
    d.on = true;
    dom.classList.add("blocks-dragging");
    if (d.touch) {
      // a finger: gaps and holes grow to a size a finger can hit; no scrolling, no menu, no selection until it is let go
      dom.classList.add("blocks-touch-drag");
      markHoles(true);
      holdMenus();
    }
    const g = doc.createElement("div");
    g.className = "blocks-drag-ghost";
    g.textContent = d.name;
    g.setAttribute("aria-hidden", "true");
    showGhost(g);
    d.ghost = g;
    moveGhost(d);
  }
  function tdone(): void {
    auto.stop();
    if (tdrag?.timer) clearTimeout(tdrag.timer);
    tdrag?.ghost?.remove();
    tdrag?.mark?.classList.remove("blocks-drop-target", "blocks-drop-replace");
    showDropLine(null);
    const grown = !!tdrag?.on && !!tdrag.touch;
    dom.classList.remove("blocks-dragging");
    dom.classList.remove("blocks-touch-drag");
    markHoles(false);
    tdrag = null;
    // (a finger's drag grew every gap and hole, and CodeMirror measured the lines it drew at that size: those it no longer draws kept the
    // grown heights, 3 times their own, and a scroll into them gave up (a block's drag, soak seed 1202). They are given their estimates
    // again)
    if (grown) ed.reseedHeights();
    freeMenus();
    doc.removeEventListener("pointermove", tMove, true);
    doc.removeEventListener("pointerup", tUp, true);
    doc.removeEventListener("pointercancel", tdone, true);
  }
  function tMove(e: PointerEvent): void {
    const d = tdrag;
    if (!d || e.pointerId !== d.id) return;
    d.cx = e.clientX;
    d.cy = e.clientY;
    if (!d.on) {
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      // a finger that moves before the long press is over is swiping the toolbar: not a drag
      if (d.touch) {
        if (moved > 8) tdone();
        return;
      }
      if (moved < 5) return;
      tbegin(d);
    }
    e.preventDefault();
    moveGhost(d);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    retarget(d, e.clientX, e.clientY);
    auto.update(e.clientX, e.clientY);
  }
  function tUp(e: PointerEvent): void {
    const d = tdrag;
    if (!d || e.pointerId !== d.id) return;
    if (d.on) {
      const hit = targetAt(e.clientX, e.clientY, null);
      // (the click that ends the drag must not press the button)
      const stop = (ev: Event): void => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      doc.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => doc.removeEventListener("click", stop, true), 0);
      tdone();
      ed.act(
        "templateDrop",
        null,
        {
          name: d.name,
          to: hit ? describeTarget(hit.target) : null,
          touch: d.touch,
        },
        () => {
          const to = hit?.target;
          if (to && refuseWhenDamaged(view.state, ed, "drop-refused")) return;
          if (to && "trash" in to) {
            // nothing made yet, nothing to throw away
          } else if (to) {
            try {
              ed.insertTemplateAt(d.name, to);
            } catch (err) {
              ed.lastError = (err as Error).message;
              ed.say((err as Error).message);
              beep("drop-refused");
            }
          } else if (overEditor(e)) beep("drop-nowhere");
        }
      );
    } else tdone();
  }
  /**
   * Call from a `pointerdown` on a toolbar button. A mouse or pen drags after moving 5 px. A finger drags after a long press (350 ms without moving
   * more than 8 px), because a finger that moves at once is swiping the toolbar, which scrolls; a tap is the button's own click.
   */
  function beginTemplateDrag(e: PointerEvent, name: string): void {
    if (e.button !== 0) return;
    tdone();
    const d: TDrag = {
      name,
      x: e.clientX,
      y: e.clientY,
      cx: e.clientX,
      cy: e.clientY,
      on: false,
      mark: null,
      id: e.pointerId,
      touch: e.pointerType === "touch",
      timer: null,
      ghost: null,
    };
    tdrag = d;
    doc.addEventListener("pointermove", tMove, true);
    doc.addEventListener("pointerup", tUp, true);
    doc.addEventListener("pointercancel", tdone, true);
    if (d.touch) {
      d.timer = setTimeout(() => {
        d.timer = null;
        if (tdrag === d) tbegin(d);
      }, LONG_PRESS_MS);
    }
  }

  /** a finger that is dragging must not scroll the page (this is only reached after a long press, before any movement) */
  const noScroll = (e: Event): void => {
    if (e.cancelable) e.preventDefault();
  };
  /** while a finger drags: no menu and no text selection (`selectstart` does not leave a shadow root, so every tree is listened to) */
  let quiet = new Set<Node>();
  function holdMenus(): void {
    quiet = treesOf(dom).trees;
    for (const t of quiet) {
      t.addEventListener("contextmenu", noScroll, true);
      t.addEventListener("selectstart", noScroll, true);
    }
  }
  function freeMenus(): void {
    for (const t of quiet) {
      t.removeEventListener("contextmenu", noScroll, true);
      t.removeEventListener("selectstart", noScroll, true);
    }
    quiet.clear();
  }
  /*
   * The listener that holds a finger's scrolling off is registered ONCE, here, before any touch begins, not when the long press is over: iOS Safari
   * only lets a touchmove listener prevent scrolling if it was there when the touch started (and treats document-level ones as passive unless
   * they say `passive: false`). It does nothing unless a finger drag is on.
   */
  const holdScroll = (e: Event): void => {
    if ((drag && drag.on && drag.touch) || (tdrag && tdrag.on && tdrag.touch))
      noScroll(e);
  };
  doc.addEventListener("touchmove", holdScroll, {
    passive: false,
    capture: true,
  });
  /** a copy of the dragged block (more than one selected: the first, with a count) that follows the pointer, as the old editor's drag preview */
  function makeBlockGhost(d: Drag): HTMLElement | null {
    const src = renderer.elementOf(d.nodeId);
    if (!src) return null;
    const copy = src.cloneNode(true) as HTMLElement;
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
    copy.classList.remove("blocks-drag-source", "blocks-selected");
    const box = doc.createElement("div");
    box.className = `blocks-drag-preview ${dom.className.match(/blocks-lang-\S+/)?.[0] ?? ""}`;
    const style = getComputedStyle(src);
    box.style.fontFamily = style.fontFamily;
    box.style.fontSize = style.fontSize;
    box.style.lineHeight = style.lineHeight;
    box.setAttribute("aria-hidden", "true"); // a picture, not a second block
    box.appendChild(copy);
    if (d.group.length > 1) {
      const n = doc.createElement("span");
      n.className = "blocks-drag-count";
      n.textContent = `+${d.group.length - 1}`;
      box.appendChild(n);
    }
    showGhost(box);
    return box;
  }
  function moveBlockGhost(d: Drag, x: number, y: number): void {
    if (!d.ghost || !d.grab) return;
    placeGhost(d.ghost, x - d.grab.dx, y - d.grab.dy - (d.touch ? 60 : 0));
  }
  function begin(d: Drag): void {
    host.commitOpen();
    d.on = true;
    d.ghost = makeBlockGhost(d);
    moveBlockGhost(d, d.x, d.y);
    dom.classList.add("blocks-dragging");
    for (const g of d.group)
      renderer.elementOf(g)?.classList.add("blocks-drag-source");
    if (d.touch) {
      dom.classList.add("blocks-touch-drag");
      markHoles(true);
      holdMenus();
    }
  }
  function clearDrag(): void {
    const grown = !!drag?.on && drag.touch;
    if (!tdrag?.on) auto.stop();
    if (drag?.timer) clearTimeout(drag.timer);
    freeMenus();
    dom.classList.remove("blocks-touch-drag");
    markHoles(false);
    if (drag) {
      drag.ghost?.remove();
      drag.mark?.classList.remove("blocks-drop-target", "blocks-drop-replace");
      for (const g of drag.group)
        renderer.elementOf(g)?.classList.remove("blocks-drag-source");
    }
    showDropLine(null);
    dom.classList.remove("blocks-dragging");
    drag = null;
    if (grown) ed.reseedHeights(); // (as after a template's drag: see tdone)
    doc.removeEventListener("pointermove", onMove, true);
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("pointercancel", onCancel, true);
  }
  function onDown(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as Element).closest?.(".blocks-edit"))
      return;
    const node = renderer.nodeOf(e.target as Element);
    // (the press focuses the block before the click comes: remember whether it already had the focus)
    pressedFocused = !!node && ed.focusedNode() === node;
    if (!node || !ed.slotOfNode(node) || renderer.gapOf(e.target as Element))
      return;
    // (a locked block is not a drag source: see atomic-lock.ts)
    if (renderer.isLocked(node)) return;
    const touch = e.pointerType === "touch";
    drag = {
      touch,
      timer: null,
      nodeId: node.id,
      group:
        renderer.isSelected(node) && ed.selectedBlocks().length
          ? ed
              .selectedBlocks()
              .filter((n) => !renderer.isLocked(n))
              .map((n) => n.id)
          : [node.id],
      x: e.clientX,
      y: e.clientY,
      on: false,
      mark: null,
      grab: (() => {
        const r = renderer.element(node).getBoundingClientRect();
        return { dx: e.clientX - r.left, dy: e.clientY - r.top };
      })(),
    };
    doc.addEventListener("pointermove", onMove, true);
    doc.addEventListener("pointerup", onUp, true);
    doc.addEventListener("pointercancel", onCancel, true);
    if (touch) {
      // The touch goes on being sent to the element it began on, even after CodeMirror takes that element out of the page (it only draws
      // what is in view, so a block that auto-scroll has moved out of view is gone). Events at a removed element do not reach the document,
      // so the `touchmove` that holds the scrolling off must also be on that element, or the browser takes the touch for a scroll (pointercancel).
      const held = e.target as Element;
      held.addEventListener("touchmove", holdScroll, { passive: false });
      const release = (): void => {
        held.removeEventListener("touchmove", holdScroll);
        held.removeEventListener("touchend", release);
        held.removeEventListener("touchcancel", release);
      };
      held.addEventListener("touchend", release);
      held.addEventListener("touchcancel", release);
      const d = drag;
      d.timer = setTimeout(() => {
        d.timer = null;
        if (drag === d) begin(d);
      }, LONG_PRESS_MS);
    }
  }
  function onMove(e: PointerEvent): void {
    if (!drag) return;
    if (!drag.on) {
      const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
      if (drag.touch) {
        // a finger that moves before the long press is over is scrolling the page: not a drag
        if (moved > 8) clearDrag();
        return;
      }
      if (moved < 5) return;
      begin(drag);
    }
    e.preventDefault();
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    retarget(drag, e.clientX, e.clientY);
    moveBlockGhost(drag, e.clientX, e.clientY);
    auto.update(e.clientX, e.clientY);
  }
  function onUp(e: PointerEvent): void {
    if (!drag) return;
    const d = drag;
    if (d.on) {
      const hit = targetAt(e.clientX, e.clientY, d.nodeId);
      swallowClick = true;
      setTimeout(() => (swallowClick = false), 0);
      clearDrag();
      ed.act(
        "drag",
        nodeNow(d.nodeId),
        {
          to: hit ? describeTarget(hit.target) : null,
          count: d.group.length,
          touch: d.touch,
        },
        () => {
          const to = hit?.target;
          const why = to && ed.whyStays(nodesOf(d.group));
          if (to && why) {
            beep("drop-refused");
            ed.say(STAYS[why]["trash" in to ? "delete" : "move"]);
          } else if (to && "trash" in to) {
            // the blocks go (with their comments) in one step, as a cut does
            const typing = focusedElement(dom);
            if (typing instanceof HTMLElement && typing.matches(".blocks-edit"))
              typing.blur();
            ed.clearSelection();
            ed.removeNodes(
              nodesOf(d.group.filter((g) => renderer.elementOf(g))),
              true
            );
            // (a finger's long press focuses no block: with nothing focused afterwards, focus goes to the block that had it last, or the first)
            const now = focusedElement(dom);
            if (!now || now === doc.body) ed.focusEditor();
          } else if (to) {
            try {
              const group = nodesOf(d.group);
              // (a block that an edit took out of the tree during the drag: refused, as moveNodes refuses a node that is gone)
              if (group.length !== d.group.length)
                throw new Error(
                  `node ${d.group.find((g) => !nodeNow(g))} is no longer in the tree: look it up again after an edit`
                );
              ed.moveNodes(group, to);
            } catch (err) {
              ed.lastError = (err as Error).message;
              beep("drop-refused");
            }
          } else if (overEditor(e)) beep("drop-nowhere");
          else dropOutside(d, e);
        }
      );
    } else clearDrag();
  }
  function onCancel(): void {
    clearDrag();
  }
  return {
    beginTemplateDrag,
    /** the click that follows a drag is not a click */
    swallowsClick: (): boolean => swallowClick,
    clearSwallow(): void {
      swallowClick = false;
    },
    /** the last press was on the block that had the focus (a second tap edits it); reading it resets it */
    takePressedFocused(): boolean {
      const was = pressedFocused;
      pressedFocused = false;
      return was;
    },
    attach(): void {
      dom.addEventListener("pointerdown", onDown as EventListener, true);
    },
    detach(): void {
      doc.removeEventListener("touchmove", holdScroll, true);
      doc.removeEventListener("keydown", onEscape, true);
      auto.stop();
      dom.removeEventListener("pointerdown", onDown as EventListener, true);
      clearDrag();
      tdone();
    },
  };
}
