/*
 * What a click is on when a box was open. The press takes the focus from the box, the box writes its text, and the lines can move before the
 * button is let go: what is under the pointer then is not what was pressed. So the block or gap is remembered at the press, and the click
 * goes there. The second click of a double click is on the same place, so it goes there too.
 */
import type { EditorInternals } from "../editor/internals";
import { treesOf } from "../draw/focus";

export interface PressHost {
  ed: EditorInternals;
  boxOpen(): boolean;
  /** a click on what was pressed that the browser gives to an element around the editor: the editor became smaller, and the button was let go below it */
  clickedOutside(e: MouseEvent): void;
}

interface Press {
  touch: boolean;
  x: number;
  y: number;
  /** the block, or the owner of the gap */
  id: number;
  /** a gap, known by the blocks beside it: the box may have written a block in the same list, which moves the index */
  gap: { slot: string; before?: number; after?: number } | null;
}

export function createPress(host: PressHost) {
  const { ed } = host;
  const { view, renderer } = ed;
  const { dom } = view;
  let press: Press | null = null;
  /** the last click went to what was pressed, and something else was under the pointer: the second click of a double click is for that too */
  let moved: Press | null = null;
  /** what listens around the editor while a press is remembered */
  let around: ReturnType<typeof treesOf> | null = null;

  function forget(): void {
    press = null;
    for (const t of around?.trees ?? [])
      t.removeEventListener("click", onClickAround, true);
    around = null;
  }

  function onDown(e: PointerEvent): void {
    forget();
    const t = e.target as Element;
    if (e.button !== 0 || !host.boxOpen() || t.closest?.(".blocks-edit"))
      return;
    const gap = renderer.gapOf(t);
    const node = gap ? gap.slot.owner : renderer.nodeOf(t);
    if (!node) return;
    press = {
      touch: e.pointerType === "touch",
      x: e.clientX,
      y: e.clientY,
      id: node.id,
      gap: gap && {
        slot: gap.slot.name,
        before: gap.slot.nodes[gap.index - 1]?.id,
        after: gap.slot.nodes[gap.index]?.id,
      },
    };
    around = treesOf(dom);
    for (const tree of around.trees)
      tree.addEventListener("click", onClickAround, true);
  }

  /** the element of what was pressed, in the page as it is now; null when it is gone */
  function elementNow({ id, gap }: Press): Element | null {
    const node = ed.doc.byId.get(id);
    const el = node && renderer.elementOf(node.id);
    if (!node || !el?.isConnected) return null;
    if (!gap) return el;
    const nodes = node.slots.find((s) => s.name === gap.slot)?.nodes ?? [];
    const before = nodes.findIndex((n) => n.id === gap.before);
    const after = nodes.findIndex((n) => n.id === gap.after);
    // (the one gap of an empty list has no block beside it)
    const alone = gap.before === undefined && gap.after === undefined;
    const index = before >= 0 ? before + 1 : alone ? 0 : after;
    if (index < 0) return null;
    return (
      Array.from(el.querySelectorAll(".blocks-gap")).find((g) => {
        const at = renderer.gapOf(g);
        return (
          at?.slot.owner.id === id &&
          at.slot.name === gap.slot &&
          at.index === index
        );
      }) ?? null
    );
  }

  /** is `e` the click of the remembered press? (not a drag, nor a click that a script or a screen reader makes) */
  const isClickOf = (p: Press, e: MouseEvent): boolean =>
    e.detail > 0 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5;

  /** the second press of such a double click: the focus stays where the first click put it, and a box that it opened stays open */
  function onMouseDown(e: MouseEvent): void {
    if (e.detail < 2 || !moved || !isClickOf(moved, e)) {
      moved = null;
      return;
    }
    forget();
    if (!(e.target as Element).closest?.(".blocks-edit")) e.preventDefault();
  }

  /** the block or gap that `t` is in, as an element */
  const placeOf = (t: Element): Element | null => {
    const node = renderer.nodeOf(t);
    return (
      t.closest?.(".blocks-gap") ??
      (node && renderer.elementOf(node.id)) ??
      null
    );
  };

  function onClickAround(e: Event): void {
    const t = e.target as Element;
    if (!press || !isClickOf(press, e as MouseEvent)) return;
    // (in the editor, or in a shadow root around it: that one's own listener judges)
    if (dom.contains(t) || around?.hosts.includes(t)) return;
    host.clickedOutside(e as MouseEvent);
  }

  return {
    /**
     * What the click `e` is on: the element that was pressed, or the click's own target. Null for the second click of a double click whose
     * first one went to what was pressed: it has nothing more to do. Reading it forgets the press.
     */
    targetOf(e: MouseEvent): Element | null {
      const own = e.target as Element;
      if (moved && e.detail > 1 && isClickOf(moved, e)) return null;
      const p = press;
      forget();
      const el = p && isClickOf(p, e) ? elementNow(p) : null;
      moved = el && !p!.touch && placeOf(own) !== el ? p : null;
      return el ?? own;
    },
    /** what a double click is on: null when its first click went to a gap, or to a block that is gone */
    doubleTargetOf(e: MouseEvent): Element | null {
      if (!moved || !isClickOf(moved, e)) return e.target as Element;
      return moved.gap ? null : elementNow(moved);
    },
    attach(): void {
      dom.addEventListener("pointerdown", onDown, true);
      dom.addEventListener("mousedown", onMouseDown, true);
    },
    detach(): void {
      dom.removeEventListener("pointerdown", onDown, true);
      dom.removeEventListener("mousedown", onMouseDown, true);
      forget();
    },
  };
}
