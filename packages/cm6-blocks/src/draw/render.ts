/*
 * Draws nodes as plain DOM and patches the page for one TreeChange.
 * No framework, no virtual DOM: an operation says what changed and only that
 * is touched.
 */
import type { EditorState, StateEffect } from "@codemirror/state";
import {
  changeCollapsed,
  changeSelection,
  collapsedField,
  selectionField,
  setSelection,
} from "../editor/id-state";
import { englishMessages, type Messages } from "../feedback/messages";
import { wordsOf } from "../language/comment-text";
import type { BlockTable } from "../language/lezer";
import type { BNode, Language, Slot, TreeChange } from "../model/types";
import { focusedElement } from "./focus";

/** what an editor gives its renderer once it has a view: the state to read the marks from, and a way to change them (one effect, one transaction) */
export interface MarkStore {
  state(): EditorState;
  dispatch(effect: StateEffect<unknown>): void;
  /** the node of an id of the current tree */
  resolve(id: number, state?: EditorState): BNode | undefined;
  /** the roots of the current tree (the renderer walks the drawn ones, not the whole index) */
  roots(): readonly BNode[];
}

/** Does the element, or one inside it, have the focus? */
export function containsFocus(el: Element): boolean {
  return el.contains(focusedElement(el));
}

export interface RenderStats {
  created: number;
  removed: number;
  attrWrites: number;
}

const FLAGS = [
  "blocks-collapsed",
  "blocks-has-comment",
  "blocks-selected",
  "blocks-attached",
  "blocks-locked",
];
/** switch one of the state classes, keeping them in one order (the checker compares the class attribute as a string) */
function flagClass(el: Element, name: string, on: boolean): void {
  const state = FLAGS.map((f) => (f === name ? on : el.classList.contains(f)));
  el.classList.remove(...FLAGS);
  FLAGS.forEach((f, i) => state[i] && el.classList.add(f));
}

/**
 * The nodes that count in aria-setsize / aria-posinset: no comment counts (one that goes with a block is not drawn as a block, one
 * that goes with none is drawn but is not counted), and a top-level piece of text that did not parse (an `error` root), or a root of no width (a recovered `;`), is not drawn.
 */
function counts(n: BNode, top: boolean): boolean {
  return (
    n.kind !== "comment" && !(top && (n.kind === "error" || n.to === n.from))
  );
}
const COLOR = /^(#[\da-f]{3,8}|[a-z]+)$/i;
const isGap = (el: Element): boolean => el.classList.contains("blocks-gap");
/**
 * The blocks that are counted with those of `slot`: all that are in the same block, whatever its slots are (the function of a call and its
 * arguments: "1 of 3", not "1 of 1" and then "1 of 2"), in the order they are drawn
 */
function family(slot: Slot): BNode[] {
  const { owner } = slot;
  if (owner.kind === "program")
    return slot.nodes.filter((n) => counts(n, true));
  // (`slot` itself: the one its owner holds may be from before the change)
  return owner.slots
    .flatMap((s) => (s.name === slot.name ? slot : s).nodes)
    .filter((n) => counts(n, false));
}

export class Renderer {
  /** the comments that go with a block, in the order of the text (the editor says which: see `commentsOf` in comments.ts) */
  attached: (node: BNode) => readonly BNode[] = () => [];
  /** has the block something that collapsing it would hide? (the editor says) */
  foldable: (node: BNode) => boolean = (n) =>
    n.slots.length > 0 || n.kind === "comment";
  /** the slot that holds a node (the editor says: a root's is its state's program slot; the node's own `slot` is null for a root) */
  slotOf: (node: BNode) => Slot | null = (n) => n.slot;
  /** is the node a comment that goes with a block? It is not drawn as a block (no treeitem): the block shows it as a popup. */
  isAttached: (node: BNode) => boolean = () => false;
  /** does the block hold comments that are no blocks (it has no list to hold them)? It and its children are repainted after each edit. */
  mayHaveStrays: (node: BNode) => boolean = () => false;
  /** a root's element is drawn / taken out of the page: the editor watches its height (see `heightWatch` in heights.ts) */
  watch?: (el: HTMLElement) => void;
  unwatch?: (el: HTMLElement) => void;
  /** the height CodeMirror should assume for a root it has not drawn (`RootWidget.estimatedHeight`; see heights.ts), -1 for its own */
  estimate?: (node: BNode) => number;
  /** the element of a drawn block, by the block's id (a block that an edit copies keeps its id, and its element) */
  private els = new Map<number, HTMLElement>();
  /** the node each element was built for (the editor's own renderer asks its store for the current one instead) */
  private nodes = new Map<number, BNode>();
  private stats: RenderStats = { created: 0, removed: 0, attrWrites: 0 };
  /**
   * The blocks that are selected (Space): drawn with aria-selected="true" and the class `blocks-selected`. With an editor's store they are the
   * ids of its `selectionField` (CodeMirror state: this is only a view of it); a renderer with no store (the old experiment's, the checker's
   * fresh drawing, the unit tests') keeps its own set.
   */
  private selection = new Set<number>();
  private store: MarkStore | null = null;
  /** the blocks a page's atomic ranges lock (atomic-lock.ts): drawn with aria-readonly="true" and the class `blocks-locked` */
  private locked: ReadonlySet<number> = new Set();

  isLocked(node: BNode): boolean {
    return this.locked.has(node.id);
  }

  /** the blocks that are locked, now (the ones that changed are painted again) */
  setLocked(ids: ReadonlySet<number>): void {
    const was = this.locked;
    if (was.size === ids.size && [...ids].every((i) => was.has(i))) return;
    this.locked = ids;
    for (const id of was) if (!ids.has(id)) this.paintLocked(id);
    for (const id of ids) if (!was.has(id)) this.paintLocked(id);
  }

  private paintLocked(id: number): void {
    const el = this.els.get(id);
    if (!el) return;
    const on = this.locked.has(id);
    if (on) el.setAttribute("aria-readonly", "true");
    else if (el.hasAttribute("aria-readonly"))
      el.removeAttribute("aria-readonly");
    flagClass(el, "blocks-locked", on);
    const node = this.liveId(id);
    // (a comment that goes with a block has no label of its own)
    if (node && el.hasAttribute("aria-label"))
      this.setAttr(el, "aria-label", this.labelOf(node));
  }

  /** the editor's view exists: the marks are read from its state from now on, and changed by transactions on it (what was set before is moved there) */
  attach(store: MarkStore): void {
    const sel = this.idsToNodes(this.selection);
    const folded = this.idsToNodes(this.folded);
    this.store = store;
    this.selection = new Set();
    this.folded = new Set();
    if (sel.length) this.setSelectedMany(sel, true);
    if (folded.length) this.setCollapsedMany(folded, true);
  }

  private idsToNodes(ids: Iterable<number>): BNode[] {
    const out: BNode[] = [];
    for (const id of ids) {
      const n = this.liveId(id);
      if (n) out.push(n);
    }
    return out;
  }

  /** the node of an id in the current tree (for a renderer with no store: the node the element was built for) */
  private liveId(id: number, state?: EditorState): BNode | undefined {
    return this.store ? this.store.resolve(id, state) : this.nodes.get(id);
  }

  /** the current version of a node (a held node can be an old copy of it, with the old offsets) */
  live(node: BNode): BNode {
    return (this.store && this.store.resolve(node.id)) || node;
  }

  /** the nodes that are drawn (each has an element), found from the roots that are drawn: not by a look at every node of the tree */
  private drawnNodes(): BNode[] {
    if (!this.store) return [...this.nodes.values()];
    const out: BNode[] = [];
    const visit = (n: BNode): void => {
      if (this.els.has(n.id)) out.push(n);
      for (const sl of n.slots) for (const c of sl.nodes) visit(c);
    };
    for (const r of this.store.roots()) if (this.els.has(r.id)) visit(r);
    return out;
  }

  /** the words of a comment, without its signs */
  private wordsOf(comment: BNode): string {
    return wordsOf(this.language.table ?? {}, comment.value ?? "");
  }

  /** the spoken label of a block: what the language says, and "with comment: ..." when a comment goes with it (all of them, when several do) */
  labelOf(node: BNode): string {
    const words = this.attached(node).map((c) => this.wordsOf(c));
    const what = this.language.describe(node);
    // (in the words: a screen reader is told of no `aria-readonly` on an item of a tree, no browser passes it on)
    const base = this.isLocked(node) ? this.msg.locked(what) : what;
    if (!words.length) return base;
    return words.length === 1
      ? this.msg.withComment(base, words[0])
      : this.msg.withComments(base, words);
  }

  /** the spoken label of every drawn block, again (the language's words changed) */
  relabelAll(): void {
    for (const n of this.drawnNodes()) this.relabel(n);
  }

  /** label and comment marker of a drawn block */
  relabel(node: BNode): void {
    const el = this.els.get(node.id);
    if (!el) return;
    if (node.kind === "comment") return this.paintAttached(el, node);
    this.setAttr(el, "aria-label", this.labelOf(node));
    this.paintComment(el, node);
  }

  /** the blocks drawn with a comment marker */
  private marked = new Set<number>();

  /** after an edit: the drawn blocks next to a comment, and those that had a marker, may have changed (a kept block is not repainted otherwise) */
  refreshComments(all = false): void {
    // (`all`: after a stay in text mode, where a comment that came with an edit had no element, so no neighbour was found through it)
    const drawn = this.drawnNodes();
    const todo = new Set<BNode>();
    if (all) for (const n of drawn) todo.add(n);
    else for (const n of drawn) if (this.marked.has(n.id)) todo.add(n);
    for (const n of drawn) {
      if (n.kind === "comment") todo.add(n); // (it may have come to go with a block, or stopped)
      if (n.slots.length && this.mayHaveStrays(n)) {
        todo.add(n); // (alone in an empty list, the comment is the block's own)
        for (const s of n.slots) for (const c of s.nodes) todo.add(c);
      }
      const sl = this.slotOf(n);
      if (!sl || (n.kind !== "comment" && sl.nodes.length < 2)) continue;
      const i = sl.nodes.indexOf(n);
      if (n.kind === "comment") {
        for (const m of [sl.nodes[i - 1], sl.nodes[i + 1]]) if (m) todo.add(m);
      } else if (
        // (a comment next to a drawn block that is outside what CodeMirror draws has no element to be found through: the block is)
        sl.nodes[i - 1]?.kind === "comment" ||
        sl.nodes[i + 1]?.kind === "comment"
      )
        todo.add(n);
    }
    for (const n of todo) if (this.els.has(n.id)) this.relabel(n);
  }

  /**
   * A comment that goes with a block is not a block: no role, not focusable, not counted, hidden (the block shows its words as a popup). One
   * that goes with none is a block of its own (a treeitem, not counted in the set sizes). Both are the same element: only its attributes differ.
   */
  private paintAttached(el: HTMLElement, node: BNode): void {
    const hidden = this.isAttached(node);
    flagClass(el, "blocks-attached", hidden);
    if (hidden) {
      for (const a of [
        "role",
        "tabindex",
        "aria-label",
        "aria-selected",
        "aria-level",
        "aria-expanded",
      ])
        if (el.hasAttribute(a)) el.removeAttribute(a);
      flagClass(el, "blocks-selected", false);
      flagClass(el, "blocks-collapsed", false);
      this.setAttr(el, "aria-hidden", "true");
      return;
    }
    if (el.hasAttribute("aria-hidden")) el.removeAttribute("aria-hidden");
    this.setAttr(el, "role", "treeitem");
    this.setAttr(el, "tabindex", "-1");
    this.setAttr(el, "aria-label", this.labelOf(node));
    this.setAttr(el, "aria-selected", this.isSelected(node) ? "true" : "false");
    flagClass(el, "blocks-selected", this.isSelected(node));
    this.setAttr(el, "aria-level", String(this.level(node)));
    this.setAttr(el, "aria-expanded", "true");
    this.paintCollapsed(el, node);
  }

  private paintComment(el: HTMLElement, node: BNode): void {
    const words = this.attached(node).map((c) => this.wordsOf(c));
    if (words.length) this.marked.add(node.id);
    else this.marked.delete(node.id);
    flagClass(el, "blocks-has-comment", words.length > 0);
    if (words.length) {
      const t = words.join("\n");
      // (the tooltip of the old words, if the mouse is on the block: comment-tip.ts)
      const was = el.getAttribute("data-comment");
      if (was !== null && was !== t && el.getAttribute("title") === was)
        el.removeAttribute("title");
      this.setAttr(el, "data-comment", t);
      // (the popup: shown while the block has focus, hidden from a screen reader, which has the words in the block's label)
      let pop = Array.from(el.children).find((k) =>
        k.classList.contains("blocks-comment")
      ) as HTMLElement | undefined;
      if (!pop) {
        pop = this.create("span", "blocks-comment");
        pop.setAttribute("aria-hidden", "true");
        el.prepend(pop);
      }
      // (several comments: each in a part of its own, with a line between them)
      if (words.length === 1) {
        if (pop.childElementCount || pop.textContent !== t) pop.textContent = t;
      } else if (
        pop.childElementCount !== words.length ||
        words.some((w, i) => pop.children[i].textContent !== w)
      )
        pop.replaceChildren(
          ...words.map((w) => {
            const part = this.create("span", "blocks-comment-part");
            part.textContent = w;
            return part;
          })
        );
    } else if (el.hasAttribute("data-comment")) {
      el.removeAttribute("data-comment");
      el.removeAttribute("title");
      for (const k of Array.from(el.children))
        if (k.classList.contains("blocks-comment")) k.remove();
    }
  }

  /** the neighbours of a slot index: a comment that came, went or changed there may belong to them */
  private relabelAround(slot: Slot, index: number): void {
    for (let j = index - 1; j <= index + 1; j++) {
      const n = slot.nodes[j];
      if (n && this.els.has(n.id)) this.relabel(n);
    }
  }

  /** the blocks that are collapsed (only their head is drawn) */
  private folded = new Set<number>();

  constructor(
    private language: Language & { table?: BlockTable },
    /** the editor's words: the same object while the locale changes */
    private msg: Messages = englishMessages
  ) {}

  element(node: BNode): HTMLElement {
    if (node.kind === "program")
      throw new Error("the program node is not drawn");
    const have = this.els.get(node.id);
    if (have) return have;
    // (a block inside a block that is not drawn: its element is made with the others, in the drawing of the root. One made alone is not
    // in any block's element, and `apply` does not reach it, so its numbers (aria-setsize) went stale when the blocks around it changed)
    const parent = node.parent;
    if (parent && parent.kind !== "program" && !this.els.has(parent.id)) {
      this.element(parent);
      const made = this.els.get(node.id);
      if (made) return made;
    }
    return this.build(node);
  }

  has(node: BNode): boolean {
    return this.els.has(node.id);
  }
  /** the element of the block with this id, if it is drawn (what something that holds an id asks) */
  elementOf(id: number): HTMLElement | undefined {
    return this.els.get(id);
  }

  /** is the block selected? */
  isSelected(node: BNode): boolean {
    return this.store
      ? this.store.state().field(selectionField).has(node.id)
      : this.selection.has(node.id);
  }

  /** the selected blocks (a copy) */
  selected(): BNode[] {
    const st = this.store;
    if (!st) return this.idsToNodes(this.selection);
    const out: BNode[] = [];
    for (const id of st.state().field(selectionField)) {
      const n = st.resolve(id);
      if (n) out.push(n);
    }
    return out;
  }

  /** make `node` selected or not (a drawn block's element is patched at once; one that is not drawn yet is drawn selected) */
  setSelected(node: BNode, on: boolean): void {
    this.setSelectedMany([node], on);
  }

  /** the same for many blocks: ONE change (one transaction), whatever the number */
  setSelectedMany(nodes: Iterable<BNode>, on: boolean): void {
    const st = this.store;
    if (!st) {
      for (const node of nodes) {
        if (on === this.selection.has(node.id)) continue;
        if (on) this.selection.add(node.id);
        else this.selection.delete(node.id);
        const el = this.els.get(node.id);
        if (el) this.paintSelected(el, on);
      }
      return;
    }
    const have = st.state().field(selectionField);
    const ids: number[] = [];
    for (const n of nodes) if (have.has(n.id) !== on) ids.push(n.id);
    if (ids.length)
      st.dispatch(changeSelection.of(on ? { add: ids } : { remove: ids }));
  }

  /** the whole selection replaced by `nodes` (one change) */
  replaceSelection(nodes: Iterable<BNode>): void {
    const st = this.store;
    if (!st) {
      for (const n of this.idsToNodes(this.selection))
        this.setSelected(n, false);
      this.setSelectedMany(nodes, true);
      return;
    }
    st.dispatch(setSelection.of(new Set([...nodes].map((n) => n.id))));
  }

  /** the editor's state changed from `before` to `after`: the blocks whose selection changed are painted (the ones that are drawn) */
  paintMarks(before: EditorState, after: EditorState): void {
    const a = before.field(selectionField);
    const b = after.field(selectionField);
    if (a !== b) {
      for (const id of a) if (!b.has(id)) this.paintId(id, false, false, after);
      for (const id of b) if (!a.has(id)) this.paintId(id, true, false, after);
    }
    const c = before.field(collapsedField);
    const d = after.field(collapsedField);
    if (c !== d) {
      for (const id of c) if (!d.has(id)) this.paintId(id, false, true, after);
      for (const id of d) if (!c.has(id)) this.paintId(id, true, true, after);
    }
  }

  private paintId(
    id: number,
    on: boolean,
    fold: boolean,
    state?: EditorState
  ): void {
    const el = this.els.get(id);
    if (!el) return;
    const n = fold ? this.liveId(id, state) : undefined;
    if (fold && !n) return;
    if (fold && n) this.paintCollapsed(el, n);
    else this.paintSelected(el, on);
  }

  isCollapsed(node: BNode): boolean {
    return this.store
      ? this.store.state().field(collapsedField).has(node.id)
      : this.folded.has(node.id);
  }

  collapsedNodes(): BNode[] {
    const st = this.store;
    if (!st) return this.idsToNodes(this.folded);
    const out: BNode[] = [];
    for (const id of st.state().field(collapsedField)) {
      const n = st.resolve(id);
      if (n) out.push(n);
    }
    return out;
  }

  setCollapsed(node: BNode, on: boolean): void {
    this.setCollapsedMany([node], on);
  }

  /** the same for many blocks: ONE change (one transaction), whatever the number */
  setCollapsedMany(nodes: Iterable<BNode>, on: boolean): void {
    const st = this.store;
    if (!st) {
      for (const node of nodes) {
        if (on === this.folded.has(node.id)) continue;
        if (on) this.folded.add(node.id);
        else this.folded.delete(node.id);
        const el = this.els.get(node.id);
        if (el) this.paintCollapsed(el, node);
      }
      return;
    }
    const have = st.state().field(collapsedField);
    const ids: number[] = [];
    for (const n of nodes) if (have.has(n.id) !== on) ids.push(n.id);
    if (ids.length)
      st.dispatch(changeCollapsed.of(on ? { add: ids } : { remove: ids }));
  }

  private paintCollapsed(el: HTMLElement, node: BNode): void {
    if (node.slots.length === 0 && node.kind !== "comment") return;
    if (el.classList.contains("blocks-attached")) return;
    if (!this.foldable(node)) {
      if (el.hasAttribute("aria-expanded")) el.removeAttribute("aria-expanded");
      flagClass(el, "blocks-collapsed", false);
      this.hideInside(el, false);
      return;
    }
    const on = this.isCollapsed(node);
    this.setAttr(el, "aria-expanded", on ? "false" : "true");
    flagClass(el, "blocks-collapsed", on);
    this.hideInside(el, on);
  }

  /** what is in a collapsed block is not for a screen reader: some of it is still drawn (the function of a call), and the label has said it */
  private hideInside(el: HTMLElement, on: boolean): void {
    for (const k of Array.from(el.children))
      if (k.hasAttribute("data-slot")) {
        if (on) this.setAttr(k, "aria-hidden", "true");
        else if (k.hasAttribute("aria-hidden"))
          k.removeAttribute("aria-hidden");
      }
  }

  /** take the selection of another renderer (the checker's fresh drawing must show the same selection) */
  adoptSelection(other: Renderer): void {
    this.selection = new Set(other.selected().map((n) => n.id));
    this.folded = new Set(other.collapsedNodes().map((n) => n.id));
    this.locked = other.locked;
  }

  private paintSelected(el: HTMLElement, on: boolean): void {
    if (el.classList.contains("blocks-attached")) return;
    this.setAttr(el, "aria-selected", on ? "true" : "false");
    flagClass(el, "blocks-selected", on);
  }

  forget(node: BNode): void {
    this.selection.delete(node.id); // (with a store, the field drops the ids of the nodes that left the tree)
    this.folded.delete(node.id);
    this.marked.delete(node.id);
    const el = this.els.get(node.id);
    if (el) {
      this.els.delete(node.id);
      this.nodes.delete(node.id);
      this.stats.removed++;
    }
    for (const slot of node.slots) for (const c of slot.nodes) this.forget(c);
  }

  /** the block `el` is in. A box that is open beside a top-level block counts as in it: that block is still the one with the focus */
  nodeOf(el: Element | null): BNode | null {
    const hit = el
      ? el.closest(".blocks-node[data-id], .blocks-pending[data-id]")
      : null;
    if (!hit) return null;
    return this.liveId(Number(hit.getAttribute("data-id"))) ?? null;
  }

  gapOf(el: Element | null): { slot: Slot; index: number } | null {
    const gap = el ? el.closest(".blocks-gap") : null;
    if (!gap) return null;
    const owner = this.nodeOf(gap);
    if (!owner) return null;
    const slot = owner.slots.find(
      (s) => s.name === gap.getAttribute("data-slot")
    );
    if (!slot) return null;
    return { slot, index: Number(gap.getAttribute("data-index")) };
  }

  takeStats(): RenderStats {
    const s = this.stats;
    this.stats = { created: 0, removed: 0, attrWrites: 0 };
    return s;
  }

  /**
   * What the changes of one edit leave to be done when all of them are made: the numbers of a list and the labels of the blocks around it are
   * written once, not after each change (a list of 1,600 blocks that were deleted together was numbered 1,600 times).
   */
  private after: {
    /** by the owner's id and the slot's name: the list after the last change, and the first index whose number may have changed */
    lists: Map<string, { slot: Slot; from: number; gaps: boolean }>;
    /** the blocks whose list changed, by id */
    owners: Map<number, BNode>;
  } | null = null;

  /** make the changes of one edit (`make` calls `apply` for each) */
  batch(make: () => void): void {
    if (this.after) return make();
    const after = (this.after = { lists: new Map(), owners: new Map() });
    try {
      make();
    } finally {
      this.after = null;
      for (const list of after.lists.values()) this.finishList(list);
      this.relabelOwners(after.owners.values());
    }
  }

  /** the list of `slot` is to be numbered from `from` on, when the changes are made; `gaps`: its gaps too */
  private changed(slot: Slot, from: number, gaps = false): void {
    const { lists } = this.after!;
    const key = `${slot.owner.id} ${slot.name}`;
    const have = lists.get(key);
    lists.set(key, {
      slot,
      from: Math.min(from, have?.from ?? from),
      gaps: gaps || !!have?.gaps,
    });
  }

  private finishList({
    slot,
    from,
    gaps,
  }: {
    slot: Slot;
    from: number;
    gaps: boolean;
  }): void {
    this.renumber(slot);
    const container = gaps ? this.containerOf(slot.owner, slot) : null;
    if (!container) return;
    this.renumberGaps(container, from);
    this.paintBetween(slot.owner, slot, container);
  }

  /** labels of the blocks around a change may have changed (and the text pieces of those that have them) */
  private relabelOwners(owners: Iterable<BNode>): void {
    const done = new Set<number>();
    for (const owner of owners)
      for (
        let n: BNode | null = owner;
        n && n.kind !== "program" && !done.has(n.id);
        n = n.parent
      ) {
        done.add(n.id);
        const el = this.els.get(n.id);
        if (!el) continue;
        this.setAttr(el, "aria-label", this.labelOf(n));
        this.paintComment(el, n);
        this.repaintPieces(n);
        this.paintCollapsed(el, n); // (there may be something to hide now, or nothing)
      }
  }

  apply(change: TreeChange): void {
    if (!this.after) return this.batch(() => this.apply(change));
    const slot = change.slot;
    const owner = slot.owner;
    const isRoot = owner.kind === "program";
    if (change.type === "replace") {
      const oldEl = this.els.get(change.old.id);
      this.forget(change.old);
      if (oldEl) {
        const el = this.element(change.node);
        oldEl.replaceWith(el);
      }
      // (a comment is not counted: a block that became a comment, or the other way round, changes the numbers around it)
      if (change.old.kind === "comment" || change.node.kind === "comment")
        this.changed(slot, 0);
    } else if (change.type === "insert") {
      if (isRoot) {
        this.changed(slot, 0);
      } else if (this.els.has(owner.id)) {
        const container = this.containerOf(owner, slot);
        const el = this.element(change.node);
        if (container && slot.kind === "list") {
          const gap = this.makeGap(slot.name, change.index);
          // (the gap in front of the block that is now after it, else the one at the end: found from that block, not by counting the gaps)
          const next = slot.nodes[change.index + 1];
          const nextEl = next && this.els.get(next.id);
          const prev = nextEl?.previousElementSibling;
          const before =
            prev && nextEl.parentElement === container && isGap(prev)
              ? prev
              : next
                ? (this.gapsOf(container)[change.index] ?? null)
                : this.lastGap(container);
          container.insertBefore(gap, before);
          container.insertBefore(el, before);
          this.changed(slot, change.index, true);
        }
      }
    } else {
      const el = this.els.get(change.node.id);
      this.forget(change.node);
      if (isRoot) {
        this.changed(slot, 0);
      } else if (this.els.has(owner.id)) {
        const container = this.containerOf(owner, slot);
        if (container && slot.kind === "list" && el) {
          const prev = el.previousElementSibling;
          const gap =
            prev && el.parentElement === container && isGap(prev)
              ? prev
              : this.gapsOf(container)[change.index];
          if (gap) {
            gap.remove();
            this.stats.removed++;
          }
          el.remove();
          this.changed(slot, change.index, true);
        }
      }
    }
    this.after.owners.set(owner.id, owner);
    this.relabelAround(slot, change.index);
  }

  /** the text between the blocks of a list, where the slot has it */
  private paintBetween(owner: BNode, slot: Slot, container: Element): void {
    if (slot.pieces) this.paintPieces(owner, slot, container);
    if (slot.among) this.paintAmong(slot, container);
  }

  /** the words between the blocks of a list (`Slot.among`): a gap that came or went moves the ones after it */
  private paintAmong(slot: Slot, container: Element): void {
    this.gapsOf(container).forEach((gap, i) => {
      const text = slot.among?.[i] ?? "";
      if (!text && !gap.classList.contains("blocks-gap-word")) return;
      if (gap.textContent !== text) {
        gap.textContent = text;
        this.stats.attrWrites++;
      }
      gap.classList.toggle("blocks-gap-word", !!text);
    });
  }

  /** the text pieces of a node's slots (after its text or its children changed) */
  private repaintPieces(node: BNode): void {
    for (const slot of node.slots) {
      if (!slot.pieces) continue;
      const container = this.containerOf(node, slot);
      if (container) this.paintPieces(node, slot, container);
    }
  }

  /** the gaps of a `pieces` slot hold the owner's source text between its children */
  private paintPieces(owner: BNode, slot: Slot, container: Element): void {
    let src: string;
    try {
      src = this.language.print(owner);
    } catch {
      return;
    }
    const kids = slot.nodes;
    const gaps = this.gapsOf(container);
    for (let i = 0; i <= kids.length; i++) {
      const gap = gaps[i];
      if (!gap) break;
      const a = i === 0 ? owner.from : kids[i - 1].to;
      const b = i < kids.length ? kids[i].from : owner.to;
      const t = src.slice(
        Math.max(0, a - owner.from),
        Math.max(0, b - owner.from)
      );
      if (gap.textContent !== t) {
        gap.textContent = t;
        this.stats.attrWrites++;
      }
      gap.classList.add("blocks-piece");
      if (t) gap.removeAttribute("aria-hidden");
      else gap.setAttribute("aria-hidden", "true");
    }
  }

  /** the spoken label of a drawn node, after what is inside it changed */
  refresh(node: BNode): void {
    const el = this.els.get(node.id);
    if (el && node.kind === "comment") this.paintAttached(el, node);
    else if (el) {
      this.setAttr(el, "aria-label", this.labelOf(node));
      this.paintComment(el, node);
      this.repaintPieces(node);
      this.paintCollapsed(el, node);
    }
    const sl = this.slotOf(node);
    if (node.kind === "comment" && sl)
      this.relabelAround(sl, sl.nodes.indexOf(node));
  }

  /** aria-setsize / aria-posinset of every drawn node of a slot (after nodes were added or removed around them) */
  renumberSlot(slot: Slot): void {
    this.renumber(slot);
  }

  // ---- building

  private create(tag: string, cls?: string): HTMLElement {
    this.stats.created++;
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    return el;
  }

  private makeGap(slotName: string, index: number): HTMLElement {
    const gap = this.create("span", "blocks-gap");
    gap.setAttribute("data-slot", slotName);
    gap.setAttribute("data-index", String(index));
    gap.setAttribute("aria-hidden", "true");
    return gap;
  }

  private level(node: BNode): number {
    let n = 0;
    for (let p: BNode | null = node; p && p.kind !== "program"; p = p.parent)
      n++;
    return n;
  }

  private build(node: BNode): HTMLElement {
    const compound = node.slots.length > 0;
    const el = this.create(
      "span",
      `blocks-node blocks-${node.kind} ${compound ? "blocks-compound" : "blocks-value"}`
    );
    this.els.set(node.id, el);
    this.nodes.set(node.id, node);
    el.id = `block-node-${node.id}`;
    el.setAttribute("role", "treeitem");
    el.setAttribute("tabindex", "-1");
    el.setAttribute("contenteditable", "false");
    el.setAttribute("data-id", String(node.id));
    el.setAttribute("aria-label", this.labelOf(node));
    this.paintComment(el, node);
    const picked = this.isSelected(node);
    el.setAttribute("aria-selected", picked ? "true" : "false");
    if (picked) flagClass(el, "blocks-selected", true);
    el.setAttribute("aria-level", String(this.level(node)));
    if (this.locked.has(node.id)) this.paintLocked(node.id);
    if (node.kind !== "comment") {
      // (a comment is not counted: it has no set size and no position)
      const sl = this.slotOf(node);
      const siblings = sl ? family(sl) : [node];
      el.setAttribute("aria-setsize", String(siblings.length));
      el.setAttribute(
        "aria-posinset",
        String(Math.max(0, siblings.indexOf(node)) + 1)
      );
    }
    if (!compound) {
      const text = this.create(
        "span",
        node.kind === "blank"
          ? "blocks-blank"
          : `blocks-literal blocks-literal-${node.dataType ?? "other"}`
      );
      // (a statement that is a word and nothing else: `break`)
      text.textContent = node.value ?? node.keyword ?? "";
      el.appendChild(text);
      // (a colour is given to the stylesheet, to show: only a `#hex` or a bare word, which can ask for nothing from outside, as `url()` would)
      if (node.dataType === "color" && COLOR.test(node.value ?? ""))
        el.style.setProperty("--blocks-color", node.value!);
      // (a comment block collapses like the old editor's: only its emoji stays)
      if (node.kind === "comment") {
        el.setAttribute("aria-expanded", "true");
        if (this.isCollapsed(node)) this.paintCollapsed(el, node);
        this.paintAttached(el, node);
      }
      return el;
    }
    this.paintCollapsed(el, node);
    if (node.modifier) {
      const md = this.create("span", "blocks-operator blocks-modifier");
      md.textContent = node.modifier;
      el.appendChild(md);
    }
    if (node.keyword) {
      const kw = this.create("span", "blocks-operator");
      kw.textContent = node.keyword;
      el.appendChild(kw);
    }
    for (const slot of node.slots) {
      this.addWord(el, slot.words, "blocks-glue blocks-word");
      if (slot.kind === "one" || slot.nodes.length)
        this.addWord(el, slot.glue, "blocks-glue");
      if (slot.kind === "one") {
        const wrap = this.create(
          "span",
          node.kind === "call" && slot.name === "func"
            ? "blocks-slot blocks-operator"
            : "blocks-slot"
        );
        wrap.setAttribute("data-slot", slot.name);
        // (an item of a tree is in a group, or in the tree itself: without it Firefox may give the wrong level)
        wrap.setAttribute("role", "group");
        for (const c of slot.nodes) wrap.appendChild(this.element(c));
        el.appendChild(wrap);
      } else {
        const args = this.create("span", "blocks-args");
        args.setAttribute("data-slot", slot.name);
        args.setAttribute("role", "group");
        slot.nodes.forEach((c, i) => {
          args.appendChild(this.makeGap(slot.name, i));
          args.appendChild(this.element(c));
        });
        args.appendChild(this.makeGap(slot.name, slot.nodes.length));
        el.appendChild(args);
        this.paintBetween(node, slot, args);
      }
    }
    this.addWord(el, node.tail, "blocks-glue blocks-word");
    // (its slots were not there yet when it was painted)
    if (el.classList.contains("blocks-collapsed")) this.hideInside(el, true);
    return el;
  }

  /** `text`, if there is any, at the end of what is in the block so far: a word or sign of its own, in no block */
  private addWord(
    el: HTMLElement,
    text: string | undefined,
    cls: string
  ): void {
    if (!text) return;
    const w = this.create("span", cls);
    w.textContent = text;
    w.setAttribute("aria-hidden", "true");
    el.appendChild(w);
  }

  // ---- patching

  private containerOf(owner: BNode, slot: Slot): Element | null {
    const el = this.els.get(owner.id);
    if (!el) return null;
    for (const child of Array.from(el.children)) {
      if (child.getAttribute("data-slot") === slot.name) return child;
    }
    return null;
  }

  private setAttr(el: Element, name: string, value: string): void {
    if (el.getAttribute(name) !== value) {
      el.setAttribute(name, value);
      this.stats.attrWrites++;
    }
  }

  /** setsize and posinset of every block that is counted with those of `slot` */
  private renumber(slot: Slot): void {
    const all = family(slot);
    all.forEach((c, i) => {
      const el = this.els.get(c.id);
      if (!el) return;
      this.setAttr(el, "aria-setsize", String(all.length));
      this.setAttr(el, "aria-posinset", String(i + 1));
    });
  }

  /** data-index of the gaps from index `from` on */
  private renumberGaps(container: Element, from: number): void {
    const gaps = this.gapsOf(container);
    for (let j = from; j < gaps.length; j++)
      this.setAttr(gaps[j], "data-index", String(j));
  }

  private lastGap(container: Element): Element | null {
    let c = container.lastElementChild;
    while (c && !isGap(c)) c = c.previousElementSibling;
    return c;
  }

  /** the gaps of a list, in order (an open edit box is among the children too, so a gap is not at an even position) */
  private gapsOf(container: Element): Element[] {
    const out: Element[] = [];
    for (let c = container.firstElementChild; c; c = c.nextElementSibling)
      if (isGap(c)) out.push(c);
    return out;
  }
}
