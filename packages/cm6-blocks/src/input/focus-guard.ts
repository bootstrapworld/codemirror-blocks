import { EditorView } from "@codemirror/view";
import { focusedElement } from "../draw/focus";
import type { Renderer } from "../draw/render";
import type { BNode } from "../model/types";

/** what the focus guard reads from the editor */
export interface FocusGuardHost {
  view: EditorView;
  renderer: Renderer;
  /** an event listener that the editor takes off when it is destroyed */
  listen(
    t: EventTarget,
    type: string,
    fn: EventListener,
    opts?: boolean | AddEventListenerOptions
  ): void;
  /** the editor is destroyed */
  gone(): boolean;
  /** blocks are showing */
  blockMode(): boolean;
  /** the editor is placing the focus itself (undo, redo): the guard keeps out of it */
  held(): boolean;
  /** the id of the block that last had the focus */
  lastId(): number | null;
  byId(id: number): BNode | null;
  hiddenByFold(n: BNode): boolean;
  isAttached(n: BNode): boolean;
  isDrawn(n: BNode): boolean;
  /** count one focus given back to a block */
  restored(): void;
}

/**
 * The focus guard: a block that has the focus is an element CodeMirror may take out of the page (a scroll, a redraw, a fold), and the
 * browser then puts the focus on the page body, where the keys go nowhere. The guard watches the focus and the user's gestures and gives
 * the focus back (to the block, once it is drawn again, or to the editor's text) unless the user left on purpose. `afterUpdate` runs
 * after each of the view's updates.
 */
export function createFocusGuard(host: FocusGuardHost) {
  const { view, renderer, listen, byId, hiddenByFold, isAttached, isDrawn } =
    host;
  /**
   * A block that has the focus is taken out of the page when scrolling leaves it outside what CodeMirror draws (the viewport): the page
   * body would have the focus, and the keys would go nowhere. The focus stays in the editor (its text) when that happens: the block
   * reports its loss while the view is being updated (`focusout` with nowhere to go), and the update's listener looks where the focus is.
   */
  let lostBlockFocus = false;
  /** the block that last took the focus and has not given it up: when it is gone from the page with the focus on the body, the focus was lost with it */
  let focusedEl: HTMLElement | null = null;
  /**
   * The block whose element lost the focus to the editor's text because an update replaced the element (a selection that grows, a fold
   * that redraws the root): the block is still there, drawn again, and takes the focus back as soon as it is drawn (soak seeds 10900198,
   * 10900339, 10901509: the next key went to CodeMirror's keymap, not the block's). Dropped when the user acts elsewhere or after a second.
   */
  let lostBlock: { id: number; until: number; scrolled?: boolean } | null =
    null;
  function refocusLostBlock(): boolean {
    if (!lostBlock || host.gone() || !host.blockMode() || host.held())
      return false;
    if (performance.now() > lostBlock.until) {
      lostBlock = null;
      return false;
    }
    const d = view.dom.ownerDocument;
    const a = focusedElement(view.dom);
    if (
      a &&
      a !== d.body &&
      a !== d.documentElement &&
      a !== view.contentDOM &&
      a.isConnected
    )
      return false; // (the focus is somewhere on purpose)
    const n = byId(lostBlock.id);
    if (!n || n.kind === "program" || hiddenByFold(n) || isAttached(n))
      return false;
    if (!isDrawn(n)) {
      // (the update moved what CodeMirror draws away from the block: it is scrolled back to, and drawn by the next look)
      if (!lostBlock.scrolled && performance.now() - lastKeyAt < 500) {
        lostBlock.scrolled = true;
        const at = n.from;
        queueMicrotask(() => {
          if (!host.gone())
            view.dispatch({
              effects: EditorView.scrollIntoView(at, { y: "nearest" }),
            });
        });
      }
      if (performance.now() - lastKeyAt >= 500) lostBlock = null; // (a scroll took it away: it stays away)
      return false;
    }
    lostBlock = null;
    host.restored();
    renderer.element(n).focus({ preventScroll: true });
    return focusedElement(view.dom) === renderer.element(n);
  }
  function keepFocusOnScroll(): void {
    if (refocusLostBlock()) return;
    if (focusedEl && !focusedEl.isConnected) lostBlockFocus = true;
    // (a block that CodeMirror takes out and puts back, as a viewport that is redrawn does, loses the focus in WebKit with no event at all:
    // it is on the page body while the block that had it is in the page again: the block gets it back)
    if (
      focusedEl &&
      focusedEl.isConnected &&
      !host.gone() &&
      host.blockMode() &&
      !host.held()
    ) {
      const d = view.dom.ownerDocument;
      const a = focusedElement(view.dom);
      if (!a || a === d.body || a === d.documentElement) {
        focusedEl.focus({ preventScroll: true });
        if (focusedElement(view.dom) === focusedEl) return;
      }
    }
    if (!lostBlockFocus) return;
    lostBlockFocus = false;
    focusedEl = null;
    if (host.gone() || !host.blockMode() || host.held()) return;
    const d = view.dom.ownerDocument;
    const a = focusedElement(view.dom);
    if (a && a !== d.body && a !== d.documentElement && a.isConnected) return;
    view.contentDOM.focus({ preventScroll: true });
  }
  // (an edit box, such as the pending one of a top-level entry, goes out of the page with a block when the scroll leaves it: its focus is
  // kept in the editor the same way; soak seed 1847)
  const holdsFocus = (t: HTMLElement | null): t is HTMLElement =>
    !!t && (!!renderer.nodeOf(t) || t.classList.contains("blocks-edit"));
  /** the block `id` lost the focus without the user's doing: it gets the focus back when it is drawn again */
  function armRefocus(id: number): void {
    lostBlock = { id, until: performance.now() + 1000 };
    // (the new element may not be in the page yet when the update's listener looks: a few more looks)
    const again = (left: number) => () => {
      if (!host.gone() && lostBlock && !refocusLostBlock() && left > 0)
        setTimeout(again(left - 1), 10);
    };
    setTimeout(again(12), 0);
  }
  /** the last press or touch in the editor: a focus that moves to the text just after one is the user's own */
  let lastPointerAt = -1e9;
  for (const type of ["pointerdown", "mousedown", "touchstart"])
    listen(view.dom, type, () => (lastPointerAt = performance.now()), true);
  /** a block took the focus and has not reported giving it up: if the text has it next, with no press between, the block's element was taken out of the page */
  let blockHasFocus = false;
  listen(view.dom, "focusin", ((e: FocusEvent) => {
    const t = e.target as HTMLElement | null;
    const had = blockHasFocus;
    blockHasFocus = !!t && t !== view.contentDOM;
    focusedEl = holdsFocus(t) ? t : null;
    if (t !== view.contentDOM) lostBlock = null;
    // (a command that redraws the focused block (fold all, grow) leaves the focus on the text in WebKit, which reports no focusout for the
    // element it took out of the page: the block that had the focus gets it back once it is drawn, as after a key and not a press)
    else if (
      had &&
      host.blockMode() &&
      !lostBlock &&
      host.lastId() !== null &&
      !(t.classList && t.classList.contains("blocks-edit")) &&
      lastKeyAt > lastPointerAt &&
      performance.now() - lastKeyAt < 500
    )
      armRefocus(host.lastId() as number);
    // (a loss that an earlier focusout reported is over: the focus went on to this element, which the update must not forget. Soak seed 3504867:
    // a box closed by Escape reports its loss, the block takes the focus, and the update that reads the report then wiped the block it had just seen)
    lostBlockFocus = false;
  }) as EventListener);
  listen(view.dom, "focusout", ((e: FocusEvent) => {
    const t = e.target as HTMLElement | null;
    blockHasFocus = false;
    if (host.blockMode() && !e.relatedTarget && holdsFocus(t)) {
      lostBlockFocus = true;
      const lost = t ? renderer.nodeOf(t) : null;
      if (
        lost &&
        !t!.classList.contains("blocks-edit") &&
        performance.now() - lastLeaveGesture >= 60 // (a press or a Tab outside gives up its focus in the same task: the loss comes at once)
      ) {
        armRefocus(lost.id);
      }
      recoverFocusLater(t, performance.now() - lastLeaveGesture < 400);
    }
    if (t === focusedEl) focusedEl = null;
  }) as EventListener);
  /**
   * A block that has the focus can lose it with no later update to notice: an edit hides it (a collapsed ancestor) or CodeMirror takes it
   * out and puts it back, and WebKit reports it by a `focusout` with nowhere to go (or by none) AFTER the last update, so the focus rests on
   * the page body. One macrotask after such a `focusout`, if the body still has the focus, it goes back to the block (or the nearest
   * enclosing block that is shown, or the editor's text) - unless the user left on purpose: a press outside the editor or a Tab just before.
   */
  let lastLeaveGesture = -1e9;
  const leaveWin = view.dom.ownerDocument;
  /** the press that was noted last, and the gesture before it */
  let noted: { press: Event; before: number } | null = null;
  const noteLeave = (e: Event): void => {
    if (e.type === "keydown" && (e as KeyboardEvent).key !== "Tab") return;
    if (e.type !== "keydown" && view.dom.contains(e.target as Node)) return;
    if (e.type !== "keydown") noted = { press: e, before: lastLeaveGesture };
    lastLeaveGesture = performance.now();
  };
  for (const type of ["keydown", "pointerdown", "mousedown", "touchstart"])
    listen(leaveWin, type, noteLeave, true);
  // (the document hears a press before the editor does, and for an editor in a shadow root the press is on the root's host, wherever it is in
  // the root: one that then comes to the editor was in it, and is no leaving)
  for (const type of ["pointerdown", "mousedown", "touchstart"])
    listen(
      view.dom,
      type,
      (e) => {
        if (noted?.press === e) lastLeaveGesture = noted.before;
        noted = null;
      },
      true
    );
  /** the last key pressed in the editor: a block that is out of the viewport after a COMMAND is scrolled back to; after a scroll by the user it is not */
  let lastKeyAt = -1e9;
  for (const type of ["keydown", "pointerdown", "mousedown", "touchstart"])
    listen(
      view.dom,
      type,
      () => {
        lostBlock = null;
        if (type === "keydown") lastKeyAt = performance.now();
      },
      true
    );
  function recoverFocusLater(t: HTMLElement, userLeft: boolean): void {
    if (userLeft) return;
    setTimeout(() => {
      if (host.gone() || !host.blockMode() || host.held()) return;
      const d = view.dom.ownerDocument;
      const a = focusedElement(view.dom);
      if (a && a !== d.body && a !== d.documentElement && a.isConnected) return;
      for (
        let el: HTMLElement | null = t;
        el && el !== view.contentDOM;
        el = el.parentElement
      ) {
        if (!el.isConnected || !holdsFocus(el) || !el.getClientRects().length)
          continue;
        el.focus({ preventScroll: true });
        if (focusedElement(view.dom) === el) return;
      }
      view.contentDOM.focus({ preventScroll: true });
    }, 0);
  }
  return { afterUpdate: keepFocusOnScroll };
}

export type FocusGuard = ReturnType<typeof createFocusGuard>;
