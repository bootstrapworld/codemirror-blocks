/*
 * The comment of a block as the mouse's tooltip. The `title` is there only while the mouse is on the block: a screen reader reads a title as the
 * block's description, and has the comment in the block's name already.
 */
export function createCommentTip() {
  let on: Element | null = null;
  const clear = (): void => {
    // (not a title that something else gave the block since)
    if (on && on.getAttribute("title") === on.getAttribute("data-comment"))
      on.removeAttribute("title");
    on = null;
  };
  return {
    over(e: Event): void {
      if ((e as PointerEvent).pointerType !== "mouse") return;
      const el = (e.target as Element).closest?.("[data-comment]") ?? null;
      if (el === on) return;
      clear();
      if (!el || el.hasAttribute("title")) return;
      el.setAttribute("title", el.getAttribute("data-comment")!);
      on = el;
    },
    clear,
  };
}
