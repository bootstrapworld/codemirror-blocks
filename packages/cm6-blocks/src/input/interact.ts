/*
 * EXPERIMENT. Keyboard and mouse for the Lezer editor. Every change is a plain
 * text change made by the editor (insertText, removeNode, replaceText); nothing
 * here touches the tree. Keys, with a block focused:
 *   ArrowDown / ArrowUp   next / previous block in document order (pre-order)
 *   ArrowRight / ArrowLeft first child / parent
 *   Delete / Backspace    remove the block (a "one" slot gets the table's blank)
 *   Enter                 on a leaf: edit its text in place (Enter commits, Escape cancels)
 *   Ctrl-] / Ctrl-[       a box for a new sibling after / before (list slots)
 *   Ctrl-Z / Ctrl-Shift-Z undo / redo through CodeMirror's history
 *   Ctrl/Cmd-C / X / V    copy / cut / paste the block's source text (the browser's copy, cut and paste events, so the
 *                         system clipboard works); paste goes after the focused block, replaces a focused blank, or replaces the focused block when it is selected
 *   Space                 select / unselect the block (aria-selected); Escape, Ctrl-Escape or Alt-Q clear the selection;
 *                         Delete, cut, copy and a drag then use the selected blocks (none selected: copy and a drag take the focused one; Delete and cut say "Nothing selected" and beep)
 *   Cmd-Enter (Mac) / Ctrl-Enter (elsewhere)   edit the whole block as text in a box (Enter commits, Shift-Enter is a newline,
 *                         Escape cancels); text that does not parse is refused: the box stays open, red, its title the message
 *   Shift-Ctrl-]          edit the comment of the block (a comment block directly above it or after it on its line; none: written above)
 *   Home / End            first / last block;  Shift-,  jump to the root;  \  read the ancestors;  Shift-\  read the children
 * Mouse: click a block to focus it (a click on a literal opens its edit box, as in the old editor; a touch needs a second tap); click a gap to open the box for a new sibling there; drag a block (pointer events,
 * so a finger or a pen too) onto a gap, a blank, or bare whitespace to move it.
 * A box refuses text that does not parse (nothing is written; red outline, the message as the title and aloud); text typed in the document itself may still read as an error root.
 */
import { redo, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import type { EditorInternals } from "../editor/internals";
import { Command, commandOf } from "./keys";
import { Help, openHelp } from "../ui/help";
import { createSearch, Search } from "../ui/search";
import { deleteNodes } from "./node-edit";
import { refuseWhenDamaged } from "./edit-guard";
import { createClipboard } from "./clipboard";
import { createEditBoxes } from "./edit-boxes";
import { createStructureSelection } from "./structure-selection";
import { createDrag } from "./drag";
import { rootOf } from "../model/node";
import type { BNode } from "../model/types";
import type { SoundEvent } from "../feedback/sound";

const kids = (n: BNode): BNode[] => n.slots.flatMap((s) => s.nodes);
const drawable = (n: BNode): boolean =>
  n.kind !== "error" && n.kind !== "program";
/** the blocks the keyboard reaches: drawn, and not a comment that goes with a block (it is shown as a popup on that block) */
type Hide = (n: BNode) => boolean;
const none: Hide = () => false;
/** the platform of the old editor's key map: Cmd-Enter on a Mac, Ctrl-Enter elsewhere */
const isMac = (): boolean =>
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || "");

/**
 * The block after (or before) the text cursor, by the old editor's rule (`getNodeAfterCur` / `getNodeBeforeCur` in `ast.ts`).
 * After: the first block that ends after the cursor, if it also starts at or after it; if the cursor is inside it, the same rule
 * among its children, falling back to the block itself. Before: the last block that starts before the cursor, drilled into its
 * last such child (even when the cursor is past its end). Null when there is none.
 */
export function blockNearCursor(
  roots: BNode[],
  cur: number,
  forward: boolean,
  hide: Hide = none
): BNode | null {
  const shown = (n: BNode): boolean => drawable(n) && !hide(n);
  const loop = (nodes: BNode[], fallback: BNode | null): BNode | null => {
    const ns = nodes.filter(shown);
    if (forward) {
      const n = ns.find((x) => x.to > cur);
      if (!n) return fallback;
      if (n.from >= cur) return n;
      const k = kids(n).filter(shown);
      return k.length === 0 ? n : loop(k, n);
    }
    const n = [...ns].reverse().find((x) => x.from < cur);
    if (!n) return fallback;
    const k = kids(n).filter(shown);
    return k.length === 0 ? n : loop(k, n);
  };
  return loop(roots, null);
}

export function lastBlock(
  roots: BNode[],
  closed: (n: BNode) => boolean = () => false,
  hide: Hide = none
): BNode | null {
  const vis = (x: BNode): BNode[] => kids(x).filter((c) => !hide(c));
  let n: BNode | null =
    [...roots].reverse().find((x) => drawable(x) && !hide(x)) ?? null;
  for (
    let k = n && !closed(n) ? vis(n) : [];
    k.length;
    k = closed(n) ? [] : vis(n)
  )
    n = k[k.length - 1];
  return n;
}

export function nextBlock(
  n: BNode,
  closed: (n: BNode) => boolean = () => false,
  hide: Hide = none,
  roots?: readonly BNode[]
): BNode | null {
  let c: BNode | null = n;
  while (c) {
    const k: BNode[] = closed(c) ? [] : kids(c);
    let r: BNode | null = null;
    if (k.length) r = k[0];
    else {
      for (let up: BNode | null = c; up && !r; up = up.parent) {
        const sibs: BNode[] = up.parent
          ? kids(up.parent)
          : [...(roots ?? [up])];
        const i: number = sibs.indexOf(up);
        if (i + 1 < sibs.length) r = sibs[i + 1];
      }
    }
    c = r;
    if (c && drawable(c) && !hide(c)) return c;
  }
  return null;
}

export function prevBlock(
  n: BNode,
  closed: (n: BNode) => boolean = () => false,
  hide: Hide = none,
  roots?: readonly BNode[]
): BNode | null {
  let c: BNode | null = n;
  while (c) {
    const p: BNode | null = c.parent;
    const sibs: BNode[] = p ? kids(p) : [...(roots ?? [c])];
    const i = sibs.indexOf(c);
    let r: BNode | null;
    if (i > 0) {
      r = sibs[i - 1];
      for (
        let k = closed(r) ? [] : kids(r);
        k.length;
        k = closed(r) ? [] : kids(r)
      )
        r = k[k.length - 1];
    } else if (p) r = p;
    else return null;
    c = r;
    if (c && c.kind === "program") return null;
    if (c && drawable(c) && !hide(c)) return c;
  }
  return null;
}

export function attachInteraction(ed: EditorInternals): {
  detach(): void;
  edit(node: BNode, typed?: string): void;
  beginTemplateDrag(e: PointerEvent, name: string): void;
  search: Search;
} {
  const { view, renderer } = ed;
  const dom = view.dom;
  const isClosed = (n: BNode): boolean => renderer.isCollapsed(n);
  const hid = (n: BNode): boolean => ed.isAttachedComment(n);

  function focusSoon(n: BNode): void {
    ed.focusDrawn(n);
    // (moving the focus can close an edit box, whose text is written: the block is looked up again)
    const now = ed.doc.byId.get(n.id);
    if (!now || ed.mode !== "blocks" || ed.focusedNode()?.id === now.id) return;
    // a root that is not drawn yet (outside the viewport): scroll to it, then try again
    view.dispatch({
      effects: EditorView.scrollIntoView(now.from, { y: "center" }),
    });
    // (the retries come after the page has had time to change: the block is held by its id)
    const h = ed.hold(now);
    const again = (left: number) => () => {
      // (a switch to text mode can come before the retry: the block readers throw there)
      if (ed.mode !== "blocks") return;
      ed.focusHeld(h);
      if (ed.focusedNode()?.id !== h.id && left > 0)
        setTimeout(again(left - 1), 30);
    };
    setTimeout(again(5), 0);
  }

  const search = createSearch(ed, {
    focus: focusSoon,
    host: () => view.dom.parentElement ?? view.dom,
  });

  /* ---- the edit boxes (edit-boxes.ts) */
  const boxes = createEditBoxes({ ed, focusSoon });
  const { editLeaf, editAll, editComment, insertBox, siblingBox, focusRoot } =
    boxes;

  type Handler = (node: BNode, e: KeyboardEvent, handled: () => void) => void;
  /* ---- selection by structure (structure-selection.ts) */
  const {
    currentSelection,
    extendBy,
    growHistory,
    inside,
    moveSelected,
    selectAround,
    selectOnly,
    selectionKey,
    shown,
  } = createStructureSelection({
    ed,
    hid,
    focusSoon,
    refuse: (event, why) => refuse(event, why),
  });
  let help: Help | null = null;
  /** one handler for each command of the key table (keys.ts): a command without one does not compile */
  const run: Record<Command, Handler> = {
    clearSelection: (_n, _e, handled) => {
      handled();
      ed.clearSelection();
    },
    editComment: (n, _e, handled) => {
      handled();
      editComment(n);
    },
    help: (n, _e, handled) => {
      handled();
      if (help) return;
      const back = ed.hold(n);
      help = openHelp(view.dom.parentElement ?? view.dom, isMac(), () => {
        help = null;
        ed.focusHeld(back);
      });
    },
    // the old editor's "Shift Focus": the focus goes to the toolbar (Tab from there comes back: the page's toolbar calls `focusEditor`)
    focusToolbar: (_n, _e, handled) => {
      if (!ed.options.focusToolbar) return;
      handled();
      ed.options.focusToolbar();
    },
    // collapse / expand: all blocks, or the current root and what is in it; focus goes to the root
    collapseAll: (n, _e, handled) => {
      handled();
      const r = rootOf(n).id;
      ed.collapseAll(true);
      focusRoot(r);
    },
    expandAll: (n, _e, handled) => {
      handled();
      const r = rootOf(n).id;
      ed.collapseAll(false);
      focusRoot(r);
    },
    // CodeMirror's fold keys: collapse the focused block, or (a leaf, or a block that cannot collapse) the nearest collapsible one around it,
    // which takes the focus (it would hide the focused block); expand the focused block
    foldBlock: (n, _e, handled) => {
      handled();
      const can = (b: BNode): boolean =>
        b.kind !== "program" && (b.slots.length > 0 || b.kind === "comment");
      let target: BNode | null = n;
      while (target && !can(target)) target = target.parent ?? null;
      if (!target) return refuse("collapse-root", "Nothing to collapse here");
      if (renderer.isCollapsed(target))
        return refuse(
          "collapse-root",
          target === n
            ? "Already collapsed"
            : "The block around this one is collapsed already"
        );
      ed.collapse(target, true); // (moves the focus to `target` when it was inside)
      if (target !== n) ed.say(ed.msg.collapsed(ed.language.describe(target)));
    },
    unfoldBlock: (n, _e, handled) => {
      handled();
      if (renderer.isCollapsed(n)) ed.collapse(n, false);
      else
        refuse(
          "collapse-root",
          "Nothing to expand: this block is not collapsed"
        );
    },
    collapseRoot: (n, _e, handled) => {
      handled();
      // (the old editor: a top-level block that is collapsed already or has nothing in it only beeps; a comment block is expandable, so it collapses)
      if (
        !n.parent &&
        (renderer.isCollapsed(n) ||
          (n.slots.length === 0 && n.kind !== "comment"))
      )
        return beep("collapse-root");
      const r = rootOf(n).id;
      ed.collapseRoot(rootOf(n), true);
      focusRoot(r);
    },
    expandRoot: (n, _e, handled) => {
      handled();
      const r = rootOf(n).id;
      ed.collapseRoot(rootOf(n), false);
      focusRoot(r);
    },
    editAll: (n, _e, handled) => {
      handled();
      editAll(n);
    },
    undo: (_n, _e, handled) => {
      handled();
      undo(view);
    },
    redo: (_n, _e, handled) => {
      handled();
      redo(view);
    },
    // (the paste event that follows is a paste before, or after: the browser makes the event)
    pasteBefore: () => clipboard.pasteBefore(true),
    paste: () => clipboard.pasteBefore(false),
    copy: () => undefined,
    cut: () => undefined,
    search: (_n, _e, handled) => {
      handled();
      search.open();
    },
    searchNext: (_n, _e, handled) => {
      handled();
      search.next();
    },
    searchPrevious: (_n, _e, handled) => {
      handled();
      search.previous();
    },
    nextSearchType: (_n, _e, handled) => {
      handled();
      search.rotor(true);
    },
    previousSearchType: (_n, _e, handled) => {
      handled();
      search.rotor(false);
    },
    insertBefore: (n, _e, handled) => {
      handled();
      siblingBox(n, false);
    },
    insertAfter: (n, _e, handled) => {
      handled();
      siblingBox(n, true);
    },
    jumpToRoot: (n, _e, handled) => {
      handled();
      const r = rootOf(n);
      if (r !== n) focusSoon(r);
    },
    readChildren: (n, _e, handled) => {
      handled();
      ed.say(ed.readChildren(n));
    },
    toggleSelection: (n, _e, handled) => {
      handled();
      if (ed.toggleSelect(n) === "refused") beep("select-refused");
    },
    readAncestors: (n, _e, handled) => {
      handled();
      const said = ed.readAncestors(n);
      if (said) ed.say(said);
      else beep("no-ancestors");
    },
    first: (_n, _e, handled) => {
      handled();
      const f = ed.roots().find((x) => drawable(x) && !hid(x));
      if (f) focusSoon(f);
    },
    last: (_n, _e, handled) => {
      handled();
      const l = lastBlock(ed.roots(), isClosed, hid);
      if (l) focusSoon(l);
    },
    next: (n, _e, handled) => {
      handled();
      const x = nextBlock(n, isClosed, hid, ed.roots());
      if (x) focusSoon(x);
      else beep("no-next");
    },
    previous: (n, _e, handled) => {
      handled();
      const x = prevBlock(n, isClosed, hid, ed.roots());
      if (x) focusSoon(x);
      else beep("no-previous");
    },
    expandOrChild: (n, _e, handled) => {
      handled();
      if (renderer.isCollapsed(n)) ed.collapse(n, false);
      else {
        const c = kids(n)[0];
        if (c) focusSoon(c);
        else beep("no-child");
      }
    },
    collapseOrParent: (n, _e, handled) => {
      handled();
      if (
        (n.slots.length > 0 || n.kind === "comment") &&
        !renderer.isCollapsed(n)
      )
        ed.collapse(n, true);
      else if (n.parent) focusSoon(n.parent);
      else beep("no-parent");
    },
    grow: (n, _e, handled) => {
      handled();
      const cur = currentSelection(n);
      const all = (x: BNode): BNode | null => {
        for (let p = x.parent; p; p = p.parent)
          if (shown(p) && cur.every((c) => inside(c, p) && c !== p)) return p;
        return null;
      };
      // (nothing selected: the block itself first, as a caret first takes its node)
      const target = ed.selectedBlocks().length ? all(cur[0]) : n;
      let group: BNode[] | null = target ? [target] : null;
      if (!target) {
        // (top level: no parent block, so the step above is the whole program: all the top-level blocks, as the siblings of a root)
        const roots = ed.roots().filter(shown);
        if (roots.length > 1 && !roots.every((r) => cur.includes(r)))
          group = roots;
      }
      if (!group) {
        refuse("no-parent", "No parent block to select");
        return;
      }
      if (growHistory.at !== selectionKey()) growHistory.clear(); // (the selection was changed by something else: its history is not ours)
      // (all the selected blocks, not the outermost: an error block inside one is selected with it, and `flat` does not reach it)
      const before = ed.selection();
      selectOnly(group);
      growHistory.push(
        before.map((b) => b.id),
        selectionKey()
      );
    },
    shrink: (_n, _e, handled) => {
      handled();
      const to = growHistory.pop(selectionKey());
      if (!to) return refuse("select-refused", "Nothing to shrink back to");
      const nodes = to.map((id) => ed.doc.byId.get(id));
      if (nodes.some((x) => !x)) {
        growHistory.clear();
        return refuse("select-refused", "Nothing to shrink back to");
      }
      // (exactly the blocks it was: what a grow came from can hold ones that `flat` leaves out, an error block that was selected)
      renderer.replaceSelection(nodes as BNode[]);
      growHistory.at = selectionKey();
    },
    extendNext: (n, _e, handled) => {
      handled();
      extendBy(n, 1);
    },
    extendPrevious: (n, _e, handled) => {
      handled();
      extendBy(n, -1);
    },
    selectSiblings: (n, _e, handled) => {
      handled();
      selectAround(n);
    },
    moveUp: (n, _e, handled) => {
      handled();
      moveSelected(n, -1);
    },
    moveDown: (n, _e, handled) => {
      handled();
      moveSelected(n, 1);
    },
    delete: (_n, _e, handled) => {
      handled();
      const sel = ed.selectedBlocks();
      if (sel.length) {
        if (refuseWhenDamaged(view.state, ed, "delete-nothing")) return;
        deleteNodes(ed, sel);
      } else {
        // (the old editor: "Nothing selected", and nothing is deleted; Cut and Copy do take the focused block)
        ed.say("Nothing selected");
        beep("delete-nothing");
      }
    },
    enter: (n, _e, handled) => {
      handled();
      if (n.slots.length === 0) editLeaf(n);
      else ed.collapse(n, !renderer.isCollapsed(n)); // (the old editor: Enter on a compound block collapses or expands it)
    },
    typeIntoHole: (n, e, handled) => {
      if (n.slots.length !== 0 || !ed.isBlank(n)) return;
      handled();
      editLeaf(n, e.key);
    },
  };

  function onKey(e: KeyboardEvent): void {
    const t = e.target as Element;
    if (t.closest?.(".blocks-edit")) return;
    const node = renderer.nodeOf(t);
    if (!node) {
      // no block has the focus, the text does: Down and Up activate the block after / before the cursor, as in the old editor
      // (in block mode; it keeps the key from moving the text cursor, as there, and beeps when there is no such block)
      if (
        ed.mode === "blocks" &&
        view.contentDOM.contains(t) &&
        commandOf(e, isMac()) === "editAll"
      ) {
        // Ctrl/Cmd-Enter has no block to edit: the old editor's handler returns and its CodeMirror 5 has no binding for the key, so nothing
        // happens; CodeMirror 6's own `Mod-Enter` (insert a blank line) must not (Ctrl/Cmd-X is the same in both: the native cut, of the line)
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // the search keys work from the text too (the old handlers do not need a block: `goToMatch` goes "from the focused block, or else from
      // the cursor"; the rotor and the dialog need nothing)
      const textCmd =
        ed.mode === "blocks" && view.contentDOM.contains(t)
          ? commandOf(e, isMac())
          : null;
      if (
        textCmd === "search" ||
        textCmd === "searchNext" ||
        textCmd === "searchPrevious" ||
        textCmd === "nextSearchType" ||
        textCmd === "previousSearchType"
      ) {
        e.preventDefault();
        e.stopPropagation();
        const at = view.state.selection.main.head;
        if (textCmd === "search") search.open(at);
        else if (textCmd === "searchNext") search.next(at);
        else if (textCmd === "searchPrevious") search.previous(at);
        else search.rotor(textCmd === "nextSearchType");
        return;
      }
      // shrink needs no focused block (the selection is what it reads): with none to go back to it says so, as it does with one
      if (textCmd === "shrink") {
        run.shrink(null as unknown as BNode, e, () => {
          e.preventDefault();
          e.stopPropagation();
        });
        return;
      }
      // the selection keys read the selected blocks, so with some selected and no block focused (a scroll took the focused block out of the
      // page, a redo drew the blocks again) they work from the first selected one, as a copy does (a move moves the selected blocks). Soak seeds 15010940, 17800921
      if (
        (textCmd === "grow" ||
          textCmd === "extendNext" ||
          textCmd === "extendPrevious" ||
          textCmd === "selectSiblings" ||
          textCmd === "moveUp" ||
          textCmd === "moveDown") &&
        ed.selectedBlocks().length
      ) {
        run[textCmd](ed.selectedBlocks()[0], e, () => {
          e.preventDefault();
          e.stopPropagation();
        });
        return;
      }
      if (
        !(ed.mode === "blocks") ||
        !view.contentDOM.contains(t) ||
        (e.key !== "ArrowDown" && e.key !== "ArrowUp")
      )
        return;
      if (
        commandOf(e, isMac()) !== (e.key === "ArrowDown" ? "next" : "previous")
      )
        return;
      const forward = e.key === "ArrowDown";
      const found = blockNearCursor(
        ed.roots(),
        view.state.selection.main.head,
        forward,
        hid
      );
      ed.act(
        forward ? "next" : "previous",
        found,
        { key: e.key, mods: "", fromCursor: true },
        () => {
          e.preventDefault();
          e.stopPropagation();
          if (found) focusSoon(found);
          else beep(forward ? "no-next" : "no-previous");
        }
      );
      return;
    }
    const cmd = commandOf(e, isMac());
    if (!cmd) return;
    // (logged when the key did something; the character that starts a box is not recorded: the box's text is, when it is committed)
    let did = false;
    const mods = [
      e.ctrlKey && "Ctrl",
      e.metaKey && "Cmd",
      e.altKey && "Alt",
      e.shiftKey && "Shift",
    ]
      .filter(Boolean)
      .join("-");
    ed.act(
      cmd,
      node,
      cmd === "typeIntoHole" ? { mods } : { key: e.key, mods },
      () =>
        run[cmd](node, e, () => {
          did = true;
          e.preventDefault();
          e.stopPropagation();
        }),
      () => !did
    );
  }

  /** a short sound is the old editor's way to say "no" (sound.ts lists the events) */
  const beep = (event: SoundEvent): void => ed.sound("beep", event);
  /** a refusal says why, as well as beeping (a beep alone is not much to go on) */
  const refuse = (event: SoundEvent, why: string): void => {
    beep(event);
    ed.say(why);
  };
  /* ---- clipboard (clipboard.ts) */
  const clipboard = createClipboard({
    ed,
    beep,
    editAll: (n, pasted) => editAll(n, pasted),
    siblingBox: (n, after, pasted) => siblingBox(n, after, pasted),
    boxOpen: () => boxes.isOpen(),
  });

  /* ---- drag and drop (drag.ts) */
  const dragging = createDrag({
    ed,
    beep,
    commitOpen: () => boxes.commitOpen(),
  });
  const { beginTemplateDrag } = dragging;

  function onClick(e: MouseEvent): void {
    const t0 = e.target as Element;
    const touch0 = (e as PointerEvent).pointerType === "touch";
    if (dragging.swallowsClick() || t0.closest?.(".blocks-edit"))
      return clicked(e);
    const g = renderer.gapOf(t0);
    ed.act(
      g ? "gapClick" : "click",
      g ? g.slot.owner : renderer.nodeOf(t0),
      g
        ? { slot: g.slot.name, index: g.index, touch: touch0 }
        : { touch: touch0, shift: e.shiftKey, detail: e.detail },
      () => clicked(e),
      () => !g && !renderer.nodeOf(t0)
    );
  }
  function clicked(e: MouseEvent): void {
    if (dragging.swallowsClick()) {
      dragging.clearSwallow();
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const t = e.target as Element;
    if (t.closest?.(".blocks-edit")) return;
    const gap = renderer.gapOf(t);
    if (gap && gap.slot.pieces) return; // (the gaps of a template string hold its text)
    if (gap) {
      const owner = gap.slot.owner;
      const gapEl = t.closest(".blocks-gap") as HTMLElement;
      insertBox(gap.slot, gap.index, owner, (input) =>
        gapEl.parentElement?.insertBefore(input, gapEl)
      );
      return;
    }
    let node = renderer.nodeOf(t);
    if (!node) return;
    // a tap on the block that already has the focus edits it (a finger has no Enter key): a leaf its text, any other block its whole text
    const touch = (e as PointerEvent).pointerType === "touch";
    const again = dragging.takePressedFocused() && touch;
    ed.focusDrawn(node);
    node = ed.doc.byId.get(node.id) ?? node; // (the focus change can close an edit box, whose text is written)
    // a click (not a drag: that one is swallowed above; not a touch: that is the second-tap rule below; not the second click of a
    // double click) on a literal opens its edit box, focused or not, as in the old editor (`normallyEditable`); a compound block only gets focus
    if (
      !touch &&
      node.slots.length === 0 &&
      node.kind !== "program" &&
      node.kind !== "comment" && // (a comment block is only focused by a click: `normallyEditable` is false for it; Enter edits it)
      e.detail <= 1 &&
      !(e.shiftKey || e.ctrlKey || e.metaKey || e.altKey)
    ) {
      editLeaf(node);
      return;
    }
    if (again && node.kind !== "program") {
      if (node.slots.length === 0) editLeaf(node);
      else editAll(node);
    }
  }

  // an error in a key's action is shown as a notice, and the key is left as handled by nothing else
  const onKeyGuarded = (e: KeyboardEvent): void => {
    try {
      onKey(e);
    } catch (err) {
      ed.reportError(err);
    }
  };
  dom.addEventListener("keydown", onKeyGuarded, true);
  function onDblClick(e: MouseEvent): void {
    const t = e.target as Element;
    if (t.closest?.(".blocks-edit")) return;
    const node = renderer.nodeOf(t);
    if (!node || (node.slots.length === 0 && node.kind !== "comment")) return;
    e.preventDefault();
    ed.act("dblclick", node, {}, () =>
      ed.collapse(node, !renderer.isCollapsed(node))
    );
  }
  dom.addEventListener("dblclick", onDblClick, true);
  dom.addEventListener("click", onClick, true);
  clipboard.attach();
  dragging.attach();
  return {
    edit: editLeaf,
    beginTemplateDrag,
    search,
    detach() {
      ed.topLevelInput = null;
      boxes.cancelOpen();
      search.close();
      help?.close();
      dom.removeEventListener("keydown", onKeyGuarded, true);
      dom.removeEventListener("click", onClick, true);
      dom.removeEventListener("dblclick", onDblClick, true);
      clipboard.detach();
      dragging.detach();
    },
  };
}
