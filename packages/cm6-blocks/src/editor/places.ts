import type { Renderer } from "../draw/render";
import { drawn } from "../model/node";
import type { BNode, Slot } from "../model/types";

/*
 * "The node now at this place": ONE function for focus, selection (and collapsing). A place is the path from the program down to a
 * node: at each step the owner, the slot's name, the index in it and how many nodes the slot held. After an edit, the place is
 * walked again from the deepest owner that is still in the tree: the node at the same index of the same slot (clamped), then down
 * the same path as far as it goes. `exact` is false when the place is gone: the slot got shorter (the block was removed), or the
 * path could not be followed to its end.
 */
export interface Step {
  /** the id of the block whose slot it is (a block is looked up by id in the current state: it may have been copied by an edit, or be gone) */
  ownerId: number;
  slot: string;
  index: number;
  count: number;
}
/** a step down from the program by the slot's name and the index in it: the same block in the same text, whatever the objects are by then */
export interface PathStep {
  slot: string;
  index: number;
}

/** what the places read from the editor: its state now, and what is drawn of it */
export interface PlacesHost {
  renderer: Renderer;
  program(): BNode;
  byId(id: number): BNode | null;
  parentOf(n: BNode): BNode | null;
  slotOf(n: BNode): Slot | null;
  /** a comment that goes with a block */
  isAttached(n: BNode): boolean;
}

/** where a block is, kept as steps from the program, and the block that is there later; and the nearest block that can take the focus */
export function createPlaces(host: PlacesHost) {
  const { renderer, byId, parentOf, slotOf, isAttached } = host;
  function placeSteps(node: BNode): Step[] {
    const steps: Step[] = [];
    for (
      let c: BNode | null = node;
      c && parentOf(c) && slotOf(c);
      c = parentOf(c)
    ) {
      steps.unshift({
        ownerId: parentOf(c)!.id,
        slot: slotOf(c)!.name,
        index: slotOf(c)!.nodes.indexOf(c),
        count: slotOf(c)!.nodes.length,
      });
    }
    return steps;
  }
  const alive = (n: BNode): boolean => byId(n.id) !== null;
  function resolvePlace(steps: Step[]): { node: BNode | null; exact: boolean } {
    let k = steps.length - 1;
    while (k >= 0 && !byId(steps[k].ownerId)) k--;
    if (k < 0) return { node: null, exact: false };
    let owner = byId(steps[k].ownerId) as BNode;
    let node: BNode | null = owner.kind === "program" ? null : owner;
    for (let i = k; i < steps.length; i++) {
      const st = steps[i];
      const sl = owner.slots.find((q) => q.name === st.slot);
      if (!sl || sl.nodes.length === 0) return { node, exact: false };
      const idx = Math.min(Math.max(st.index, 0), sl.nodes.length - 1);
      node = sl.nodes[idx];
      if (i === steps.length - 1)
        return {
          node,
          exact:
            st.index >= 0 &&
            st.index < sl.nodes.length &&
            sl.nodes.length >= st.count,
        };
      owner = node;
    }
    return { node, exact: false };
  }
  /** a block that can be drawn, near `node`: itself, a neighbour in its slot, then up the parents */
  function nearestDrawn(node: BNode | null): BNode | null {
    let c = node;
    while (c && c.kind !== "program") {
      if (isDrawn(c)) return c;
      const sibs = slotOf(c) ? slotOf(c)!.nodes : [];
      const i = sibs.indexOf(c);
      for (let d = 1; d < sibs.length; d++) {
        for (const j of [i - d, i + d])
          if (sibs[j] && isDrawn(sibs[j])) return sibs[j];
      }
      c = parentOf(c);
    }
    return null;
  }
  const isDrawn = (n: BNode): boolean =>
    drawn(n) &&
    n.kind !== "program" &&
    renderer.has(n) &&
    renderer.element(n).isConnected &&
    !isAttached(n) && // (a comment that goes with a block is not shown: it cannot take the focus)
    !hiddenByFold(n);
  /** is the block inside one that is collapsed (its element is in the page but not shown, and cannot take the focus)? */
  function hiddenByFold(n: BNode): boolean {
    for (let p = parentOf(n); p && p.kind !== "program"; p = parentOf(p))
      if (renderer.isCollapsed(p)) return true;
    return false;
  }

  /** the deepest node containing `pos`, else the nearest root before it */
  function deepestAt(pos: number): BNode | null {
    let owner: BNode = host.program();
    let best: BNode | null = null;
    for (;;) {
      const kids = owner.slots.flatMap((s) => s.nodes);
      const hit =
        kids.find((k) => k.from <= pos && pos < k.to) ??
        (owner.kind === "program"
          ? ([...kids].reverse().find((k) => k.to <= pos) ?? kids[0])
          : undefined);
      if (!hit) return best;
      best = hit;
      if (!(hit.from <= pos && pos < hit.to)) return best;
      owner = hit;
    }
  }

  function pathOf(node: BNode): PathStep[] {
    const steps: PathStep[] = [];
    for (
      let c: BNode | null = node;
      c && parentOf(c) && slotOf(c);
      c = parentOf(c)
    )
      steps.unshift({
        slot: slotOf(c)!.name,
        index: slotOf(c)!.nodes.indexOf(c),
      });
    return steps;
  }
  function resolvePath(steps: PathStep[]): BNode | null {
    let owner: BNode = host.program();
    let node: BNode | null = null;
    for (const st of steps) {
      const sl = owner.slots.find((q) => q.name === st.slot);
      const next = sl && sl.nodes[st.index];
      if (!next) return null;
      node = next;
      owner = next;
    }
    return node;
  }
  return {
    placeSteps,
    resolvePlace,
    pathOf,
    resolvePath,
    alive,
    isDrawn,
    hiddenByFold,
    nearestDrawn,
    deepestAt,
  };
}
