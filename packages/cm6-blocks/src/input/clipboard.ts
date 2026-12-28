import type { EditorInternals } from "../editor/internals";
import { focusedElement, treesOf } from "../draw/focus";
import type { SoundEvent } from "../feedback/sound";
import type { BNode } from "../model/types";
import { copyNodes, placeTexts, refusePaste, takeOut } from "./node-edit";

/** what the clipboard needs from the interaction layer */
export interface ClipboardHost {
  ed: EditorInternals;
  beep(event: SoundEvent): void;
  /** the edit boxes a paste that does not parse opens at its place, with the text and why it was refused */
  editAll(node: BNode, pasted?: { text: string; message: string }): void;
  siblingBox(
    node: BNode,
    after: boolean,
    pasted?: { text: string; message: string }
  ): void;
  /** an edit box is open */
  boxOpen(): boolean;
}

/**
 * Copy, cut and paste of blocks: the browser's clipboard events on the editor (and a copy of a page selection outside it while a block has
 * the focus), each recorded in the activity log. What was copied is kept as its blocks' texts, so that blocks copied together are pasted
 * as separate elements.
 */
export function createClipboard(host: ClipboardHost) {
  const { ed, beep } = host;
  const { view, renderer } = ed;
  const dom = view.dom;
  const { trees } = treesOf(dom);
  let pasteBefore = false;
  let clip = "";
  let clipItems: string[] = [];
  /** the parse errors of the program that `clip` was cut from (-1: it was copied): pasted back, a block may bring its own again */
  let cutErrors = -1;
  /**
   * the block the event is about: the one that has the focus, else the one it is on. (Firefox sends the event to where the page's selection
   * is, which can still be in a block that had the focus before: a paste went beside that one, a copy took it)
   */
  const active = (e: Event): BNode | null => {
    const t = e.target as Element | null;
    if (!t || !t.closest || t.closest(".blocks-edit")) return null;
    const a = focusedElement(dom);
    const focused = a && dom.contains(a) ? renderer.nodeOf(a) : null;
    return focused ?? renderer.nodeOf(t);
  };
  /**
   * the block a copy or cut is about: the one the event is on, else (the event is on a `.cm-line`: the browser's copy of a selection that
   * spans lines targets the line, not the block, and a page selection somewhere else targets what it starts in) the focused one, or the
   * first selected when blocks are selected; with none selected, the focused one (a copy takes it; a cut takes only selected blocks)
   */
  const copyActive = (e: Event): BNode | null => {
    const node = active(e);
    if (node) return node;
    const t = e.target as Element | null;
    if (!t || !t.closest || t.closest(".blocks-edit") || ed.mode !== "blocks")
      return null;
    const sel = ed.selectedBlocks();
    return sel.length ? (ed.focusedNode() ?? sel[0]) : ed.focusedNode();
  };
  /** the block a paste is about: `active`, else (Firefox: the event is on the page's body) the focused one */
  const pasteActive = (e: Event): BNode | null => {
    if (dom.contains(e.target as Node | null)) return active(e);
    return ed.mode === "blocks" ? ed.focusedNode() : null;
  };
  /** the selected blocks, else the focused one: what copy and cut take (in document order) */
  const takes = (node: BNode): BNode[] => {
    const sel = ed.selectedBlocks();
    return sel.length ? sel : ed.slotOfNode(node) ? [node] : [];
  };
  function onCopy(
    e: ClipboardEvent,
    cut: boolean,
    d: Record<string, unknown>
  ): void {
    const node = copyActive(e);
    if (!node) return;
    if (cut && !ed.selectedBlocks().length) {
      // CHANGED from the old editor, which says "Nothing selected" without a sound (a decision of the owner): cut takes only the
      // selected blocks, and with none it says so, beeps, and does nothing (the clipboard and the text stay as they are, no history entry)
      e.preventDefault();
      e.stopPropagation();
      ed.say("Nothing selected");
      beep("cut-nothing");
      return;
    }
    const nodes = takes(node);
    if (!nodes.length) return;
    e.preventDefault();
    e.stopPropagation();
    const copy = (): void => {
      clipItems = copyNodes(ed, nodes, cut);
      clip = clipItems.join("\n");
      cutErrors = cut ? ed.errorCount() : -1;
      d.text = clip; // (the old editor's log keeps what was copied: "CLIP")
      e.clipboardData?.setData("text/plain", clip);
    };
    if (cut) takeOut(ed, nodes, true, "cut-nothing", copy);
    else copy();
  }
  function onPaste(e: ClipboardEvent, d: Record<string, unknown>): void {
    const node = pasteActive(e);
    if (!node) return;
    const text = e.clipboardData?.getData("text/plain") || clip;
    e.preventDefault();
    e.stopPropagation();
    if (!text.trim()) return;
    const before = pasteBefore;
    pasteBefore = false;
    d.text = text;
    d.before = before;
    // text that does not parse opens a box at the place the paste would have gone (the box is the feedback: no beep)
    const items = clipItems.length > 1 && text === clip ? clipItems : [text];
    const over = renderer.isSelected(node);
    let words = false;
    try {
      const against = ed.askPaste(node, items, before, over);
      words = against.words;
      const back = text === clip && against.errors <= cutErrors;
      if (against.message && !back) {
        const pasted = { text: items.join("\n"), message: against.message };
        ed.clearSelection();
        if (over || ed.isBlank(node)) host.editAll(node, pasted);
        else host.siblingBox(node, !before, pasted);
        if (host.boxOpen()) return;
      }
    } catch {
      // (nowhere for it to go: the paste below says so)
    }
    // (a box cannot open everywhere: without one the text goes in with its errors, as any edit of blocks does)
    if (words) return refusePaste(ed);
    try {
      // the focused block is selected (or inside a selected one): the paste REPLACES that block (the old editor's Case 1, `ReplaceNodeTarget`:
      // only the focused block, not the other selected ones; the whole selection is cleared afterwards; one undo step; nothing is announced)
      if (over) {
        d.over = true;
        placeTexts(ed, node, items, before, true);
        ed.clearSelection();
        return;
      }
      // several blocks were copied and the clipboard still holds them: they go in as separate elements
      placeTexts(ed, node, items, before, false);
      ed.clearSelection();
    } catch (err) {
      ed.lastError = (err as Error).message;
      ed.say(ed.msg.cannotPaste(!!d.over, before));
      beep("paste-refused");
    }
  }
  const onCopyEv = (e: Event) => {
    const d: Record<string, unknown> = {};
    ed.act(
      "copy",
      copyActive(e),
      d,
      () => onCopy(e as ClipboardEvent, false, d),
      () => !d.text
    );
  };
  const onCutEv = (e: Event) => {
    const d: Record<string, unknown> = {};
    ed.act(
      "cut",
      copyActive(e),
      d,
      () => onCopy(e as ClipboardEvent, true, d),
      () => !d.text
    );
  };
  // (a page selection OUTSIDE the editor, a label above it say, makes the browser send the copy there though a block of the editor has the
  // keyboard focus: the copy is the editor's when the focus is in a block, as a copy of a selection that starts in the editor's own lines;
  // Firefox sends every paste to the page's body when what has the focus is not editable, as a block is not)
  const onOutsideEv = (e: Event) => {
    const t = e.target as Node | null;
    if (treesOf(dom).hosts.includes(t as Element)) return; // (it is in a tree further in, which hears it too)
    const a = focusedElement(dom);
    if (!t || dom.contains(t) || !a || !dom.contains(a)) return;
    if (a.closest(".blocks-edit") || (t as Element).closest?.(".cm-editor"))
      return; // (a box of ours, or the copy of another editor)
    ({ cut: onCutEv, copy: onCopyEv, paste: onPasteEv })[
      e.type as "cut" | "copy" | "paste"
    ](e);
  };
  const onPasteEv = (e: Event) => {
    const d: Record<string, unknown> = {};
    ed.act(
      "paste",
      pasteActive(e),
      d,
      () => onPaste(e as ClipboardEvent, d),
      () => !d.text
    );
  };
  return {
    /** the paste that follows is a paste before the block (Shift with the paste keys), or after it */
    pasteBefore(on: boolean): void {
      pasteBefore = on;
    },
    attach(): void {
      dom.addEventListener("copy", onCopyEv, true);
      dom.addEventListener("cut", onCutEv, true);
      for (const t of trees) {
        t.addEventListener("copy", onOutsideEv, true);
        t.addEventListener("cut", onOutsideEv, true);
        t.addEventListener("paste", onOutsideEv, true);
      }
      dom.addEventListener("paste", onPasteEv, true);
    },
    detach(): void {
      dom.removeEventListener("copy", onCopyEv, true);
      dom.removeEventListener("cut", onCutEv, true);
      for (const t of trees) {
        t.removeEventListener("copy", onOutsideEv, true);
        t.removeEventListener("cut", onOutsideEv, true);
        t.removeEventListener("paste", onOutsideEv, true);
      }
      dom.removeEventListener("paste", onPasteEv, true);
    },
  };
}
