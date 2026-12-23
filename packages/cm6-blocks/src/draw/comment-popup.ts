import type { EditorView } from "@codemirror/view";
import { focusedElement } from "./focus";

/**
 * The popup with a block's comment hangs from the top of the block; where that would put it below the bottom of the editor it is held at
 * the block's bottom edge instead and grows upwards (unless that leaves it above the top too). Placed when a block gets focus, and again
 * a frame later and when the editor scrolls.
 */
export function createCommentPopup(view: EditorView, gone: () => boolean) {
  let placed: HTMLElement | null = null;
  const place = (): void => {
    if (gone()) return;
    const el = focusedElement(view.dom);
    const pop = el?.querySelector?.(
      ":scope > .blocks-comment"
    ) as HTMLElement | null;
    // (the popup that was held at the bottom edge when its block had the focus is let go of when the focus is elsewhere: a block that kept
    // its element through an undo or a drop keeps the class otherwise)
    if (placed && placed !== pop)
      placed.classList.remove("blocks-comment-above");
    placed = pop;
    if (!pop) return;
    pop.classList.remove("blocks-comment-above");
    const room = view.dom.getBoundingClientRect();
    if (pop.getBoundingClientRect().bottom > room.bottom) {
      pop.classList.add("blocks-comment-above");
      if (pop.getBoundingClientRect().top < room.top)
        pop.classList.remove("blocks-comment-above");
    }
  };
  /** the focus left the block: its popup hangs from the top again */
  const release = (): void => {
    placed?.classList.remove("blocks-comment-above");
    placed = null;
  };
  return { place, release };
}
