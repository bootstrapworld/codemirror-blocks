/*
 * The bar between two panes of a flex box, which gives one more room and the other less: dragged, or moved with the arrow keys (Home and End go
 * as far as it goes, a double-click makes the two equal). The share of the first pane, in percent, is its `flex-grow`, and what is left is the
 * second's, so it stays the same share when the page gets another size.
 */
const LEAST = 15;
const STEP = 2;

/** `narrow`: where the page has the panes above each other, and the bar lies between them */
export function mountSplitBar(
  bar: HTMLElement,
  [first, last]: [HTMLElement, HTMLElement],
  narrow: MediaQueryList
): void {
  let share = 50;
  function set(to: number): void {
    share = Math.min(100 - LEAST, Math.max(LEAST, to));
    first.style.flexGrow = String(share);
    last.style.flexGrow = String(100 - share);
    bar.setAttribute("aria-valuenow", String(Math.round(share)));
  }
  const turn = (): void =>
    bar.setAttribute(
      "aria-orientation",
      narrow.matches ? "horizontal" : "vertical"
    );

  /** how far the pointer is from the bar's middle, while it is dragged */
  let grip: number | null = null;
  const along = (e: PointerEvent): number =>
    narrow.matches ? e.clientY : e.clientX;
  /** where an element starts and how long it is, in the direction that the bar moves in */
  const extent = (el: HTMLElement): { start: number; size: number } => {
    const r = el.getBoundingClientRect();
    return narrow.matches
      ? { start: r.top, size: r.height }
      : { start: r.left, size: r.width };
  };
  bar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // (no text is selected)
    bar.focus();
    bar.setPointerCapture(e.pointerId);
    const { start, size } = extent(bar);
    grip = along(e) - (start + size / 2);
  });
  bar.addEventListener("pointermove", (e) => {
    if (grip === null) return;
    const room = extent(first).size + extent(last).size;
    const before = along(e) - grip - extent(bar).size / 2;
    set((100 * (before - extent(first).start)) / room);
  });
  bar.addEventListener("lostpointercapture", () => (grip = null));
  bar.addEventListener("dblclick", () => set(50));
  bar.addEventListener("keydown", (e) => {
    const to = {
      ArrowLeft: share - STEP,
      ArrowUp: share - STEP,
      ArrowRight: share + STEP,
      ArrowDown: share + STEP,
      Home: LEAST,
      End: 100 - LEAST,
    }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    set(to);
  });

  bar.setAttribute("aria-valuemin", String(LEAST));
  bar.setAttribute("aria-valuemax", String(100 - LEAST));
  narrow.addEventListener("change", turn);
  turn();
  set(share);
}
