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
import { createAutoScroll } from "./autoscroll";
import { redo, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import type { Held, EditorInternals } from "../editor/internals";
import { plainComment } from "../draw/render";
import { Command, commandOf } from "./keys";
import { Help, openHelp } from "../ui/help";
import { createSearch, Search } from "../ui/search";
import { dropLineAt } from "../draw/drop-line";
import {
  copyNodes,
  deleteNodes,
  isOpenBody,
  moveNodesBy,
  placeTexts,
  type MoveInfo,
} from "./node-edit";
import { refuseWhenDamaged, runGuarded } from "./edit-guard";
import type { BNode, Slot } from "../model/types";
import {
  extendTarget,
  outermost,
  siblingsAcross,
  siblingSpan,
  type EyeHost,
} from "./eye-siblings";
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

type Field = HTMLInputElement | HTMLTextAreaElement;

export function attachInteraction(ed: EditorInternals): {
  detach(): void;
  edit(node: BNode, typed?: string): void;
  beginTemplateDrag(e: PointerEvent, name: string): void;
  search: Search;
} {
  const { view, renderer } = ed;
  const dom = view.dom;
  let open: { cancel(): void; commit(): void } | null = null;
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

  /** a text box, placed by `put`; Enter or blur calls `commit(text)` (an empty text on blur does not), Escape or Alt-Q cancels */
  /** `emptyEnterCommits`: Enter on an empty box commits (the comment box: emptying it removes the comment, a feature of this editor) */
  type Log = {
    action: string;
    /** the block the box belongs to (held by id: an edit elsewhere may copy it or take it away) */
    target: Held | null;
    emptyEnterCommits?: boolean;
  };
  function box(
    log: Log,
    initial: string,
    put: (input: Field) => void,
    done: () => void,
    commit: (text: string) => void,
    select = true,
    multiline = false,
    check?: (text: string) => string | null,
    initialError?: string
  ): void {
    open?.cancel();
    ed.clearSelection(); // (the old editor clears the selection when a box opens)
    const input = multiline
      ? dom.ownerDocument.createElement("textarea")
      : dom.ownerDocument.createElement("input");
    input.className = multiline ? "blocks-edit blocks-edit-all" : "blocks-edit";
    input.value = initial;
    const fit = () => {
      if (input instanceof HTMLTextAreaElement) {
        const lines = input.value.split("\n");
        input.rows = lines.length;
        input.cols = Math.max(2, ...lines.map((l) => l.length + 1));
      } else input.size = Math.max(2, input.value.length + 1);
    };
    fit();
    // a text that does not parse is refused (as in the old editor): nothing is written, the box stays open and red, and its title is
    // the message (also `aria-invalid`, and said aloud). Editing the text again clears it
    // (and shown as a small red line under the box: `blocks-error-message`, aria-hidden since the message is spoken)
    let line: HTMLElement | null = null;
    const clearRefusal = () => {
      if (line) ed.remeasureHeights();
      line?.remove();
      line = null;
      input.classList.remove("blocks-error");
      input.removeAttribute("title");
      input.removeAttribute("aria-invalid");
    };
    const refuse = (message: string) => {
      input.classList.add("blocks-error");
      input.title = message;
      input.setAttribute("aria-invalid", "true");
      if (!line) {
        line = dom.ownerDocument.createElement("div");
        line.className = "blocks-error-message";
        line.setAttribute("aria-hidden", "true");
        input.insertAdjacentElement("afterend", line);
      }
      line.textContent = message;
      ed.remeasureHeights();
      ed.say(message);
    };
    input.addEventListener("input", () => {
      fit();
      ed.remeasureHeights(); // (a box that grows with what is typed makes its line taller)
      clearRefusal();
    });
    let finished = false;
    // (an edit made elsewhere, or a replaced document, may take the block the box belongs to out of the tree: what is typed has nowhere to go)
    const dead = (): boolean => !!log.target && !ed.held(log.target);
    /** the block of the log entry, as it is now (null: gone, or no block) */
    const target = (): BNode | null =>
      log.target ? ed.held(log.target) : null;
    const finish = (): void => {
      if (finished) return;
      finished = true;
      open = null;
      line?.remove();
      input.remove();
      done();
      ed.remeasureHeights(); // (the block was taller with the box in it: the line numbers must follow)
    };
    // (commit: what a drag does to an open box: what was typed is written first, as when the box loses focus)
    const self = {
      cancel: finish,
      commit: () => input.dispatchEvent(new FocusEvent("blur")),
    };
    input.addEventListener("keydown", ((e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter" && !(multiline && e.shiftKey)) {
        e.preventDefault();
        const t = input.value;
        const message = t.trim() === "" ? null : (check?.(t) ?? null);
        if (message) {
          refuse(message);
          return;
        }
        finish();
        if (dead()) return;
        // an emptied box does nothing, as in the old editor (`NodeEditable`: "no insertion value": the box closes, the block stays) and as
        // the blur below: the same for a leaf's box, the Cmd/Ctrl-Enter box and an insertion box (the comment box keeps its own rule: see `emptyEnterCommits`)
        if (t.trim() === "" && !log.emptyEnterCommits)
          ed.act(
            log.action + "Cancel",
            target(),
            { how: "enter-empty" },
            () => {}
          );
        else
          ed.act(log.action, target(), { how: "enter", text: t }, () =>
            commit(t)
          );
      } else if (e.key === "Escape" || (e.altKey && e.code === "KeyQ")) {
        e.preventDefault();
        ed.act(log.action + "Cancel", target(), {}, finish);
      }
    }) as EventListener);
    // (blur commits, as in the old editor, unless the text is empty: that cancels. Focus goes where the click put it)
    const onBlur = (e: Event): void => {
      if (finished) return;
      const t = input.value;
      const to = (e as FocusEvent).relatedTarget as HTMLElement | null;
      const message = t.trim() === "" ? null : (check?.(t) ?? null);
      if (message) {
        refuse(message);
        queueMicrotask(() => {
          if (!finished && input.isConnected) input.focus();
        });
        return;
      }
      finish();
      if (t.trim() !== "" && !dead())
        ed.act(log.action, target(), { how: "blur", text: t }, () => commit(t));
      if (to && to.isConnected && to.focus) to.focus();
    };
    input.addEventListener("blur", (e) => {
      // (Chromium sends the blur of a focused input that an update has just taken out of the page while that update is still going on, and
      // CodeMirror takes no dispatch then: the box is closed and its text written when the update is over, if its block is still there)
      if ((view as unknown as { updateState: number }).updateState !== 0)
        queueMicrotask(() => onBlur(e));
      else onBlur(e);
    });
    // (a box that CodeMirror takes out of the page, as a scroll that leaves its block outside the viewport does: Chromium sends the blur of
    // a focused input that is removed, WebKit sends nothing and the focus is on the body. The box then closes as a blur closes it. A box
    // that is moved and put back in the same update is in the page again when this runs)
    let seen = false;
    const lost = new MutationObserver(() => {
      if (finished) return lost.disconnect();
      if (input.isConnected) seen = true;
      const d = input.ownerDocument;
      if (
        seen &&
        !input.isConnected &&
        (!d.activeElement || d.activeElement === d.body)
      ) {
        input.dispatchEvent(new FocusEvent("blur"));
        // (the box is closed or refused: the focus is not left on the page body, it stays in the editor, as Chromium leaves it)
        const a = d.activeElement;
        if (!a || a === d.body) view.contentDOM.focus({ preventScroll: true });
      }
    });
    lost.observe(dom, { childList: true, subtree: true });
    put(input);
    ed.remeasureHeights();
    open = self;
    input.focus();
    if (select) input.select();
    else input.setSelectionRange(input.value.length, input.value.length);
    if (initialError) refuse(initialError);
  }

  function editLeaf(node: BNode, typed?: string): void {
    // (a box that is open in this block goes first: its input is the first child, which the new one would be put before)
    open?.cancel();
    ed.focusDrawn(node);
    node = ed.doc.byId.get(node.id) ?? node; // (the focus change can close another box, whose text is written)
    const el = renderer.element(node);
    // a node that is not drawn (outside the viewport) has no place for a box: it would sit in a detached element and show up later
    if (!el.isConnected) return;
    const text = el.firstElementChild as HTMLElement | null;
    const h = ed.hold(node);
    const back = () => {
      if (text) text.classList.remove("blocks-text-hidden");
      ed.focusHeld(h);
    };
    ed.say(ed.msg.editing(typed ?? node.value ?? ""));
    box(
      { action: "edit", target: h },
      typed ?? (node.kind === "blank" ? "" : (node.value ?? "")),
      (input) => {
        if (text) {
          text.classList.add("blocks-text-hidden");
          el.insertBefore(input, text);
        } else el.appendChild(input);
      },
      back,
      (t) => {
        // (the box is only committed while its block is in the tree: see `dead`)
        const n = ed.held(h);
        if (!n || t === (n.value ?? "")) return;
        ed.replaceText(n, t);
        ed.say(ed.msg.changed(t));
      },
      typed === undefined,
      // (a text with line breaks, such as a docstring, goes in a textarea: an input would drop the breaks, and leaving the box would write that)
      (typed ?? node.value ?? "").includes("\n"),
      (t) => {
        const n = ed.held(h);
        return !n || t === (n.value ?? "") ? null : ed.refuseReplace(n, t);
      }
    );
  }

  /** Cmd-Enter / Ctrl-Enter: the whole text of the block in a box (a textarea sized to it); Enter commits, Shift-Enter is a newline */
  function editAll(
    node: BNode,
    pasted?: { text: string; message: string }
  ): void {
    ed.focusDrawn(node);
    node = ed.doc.byId.get(node.id) ?? node;
    const el = renderer.element(node);
    if (!el.isConnected) return;
    const initial = ed.copyText(node);
    const h = ed.hold(node);
    const line = view.state.doc.lineAt(node.from);
    const indent = (
      line.text
        .slice(0, node.from - line.from)
        .match(/^[ \t]*/) as RegExpMatchArray
    )[0];
    ed.say(ed.msg.editing(ed.language.describe(node)));
    // the text to write for what was typed (null: nothing to change)
    const allText = (t: string) => {
      const n = ed.held(h);
      const v = t.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
      if (!n || v.trim() === "" || v === initial) return null;
      // (a Python statement's range ends with its newline: the text typed does not, so what the old range ended with stays)
      const tail = (
        view.state.doc
          .sliceString(n.from, n.to)
          .match(/\s*$/) as RegExpMatchArray
      )[0];
      return { v, snippet: ed.reindentText(v, indent) + tail, node: n };
    };
    box(
      { action: "editAll", target: h },
      pasted?.text ?? initial,
      (field) => {
        el.classList.add("blocks-editing");
        field.setAttribute(
          "aria-label",
          `editing ${ed.language.describe(node)}`
        );
        el.appendChild(field);
      },
      () => {
        el.classList.remove("blocks-editing");
        ed.focusHeld(h);
      },
      (t) => {
        const r = allText(t);
        if (!r) return;
        try {
          ed.replaceText(r.node, r.snippet);
          ed.say(ed.msg.changed(r.v.replace(/\s+/g, " ")));
        } catch (err) {
          ed.lastError = (err as Error).message;
        }
      },
      false,
      true,
      (t) => {
        const r = allText(t);
        return r ? ed.refuseReplace(r.node, r.snippet) : null;
      },
      pasted?.message
    );
  }

  /** Shift-Ctrl-]: a box for the comment of a block (the old editor's "Edit Comment") */
  function editComment(node: BNode): void {
    if (ed.language.table.noComments) return ed.say(ed.msg.noComments);
    // (a comment block is its own comment: the same box, on the words, and emptying it removes the block)
    const host = node.kind === "comment" ? node : ed.commentHost(node);
    if (renderer.isCollapsed(host)) ed.collapse(host, false);
    const c = node.kind === "comment" ? node : ed.commentOf(host);
    const raw = c ? view.state.doc.sliceString(c.from, c.to) : "";
    const words = c ? plainComment(raw) : "";
    ed.say(
      c
        ? ed.msg.editingComment(words)
        : "adding a comment.  Use Enter to save, and Alt-Q to cancel"
    );
    const h = ed.hold(host);
    box(
      { action: "comment", target: h, emptyEnterCommits: true },
      words,
      (input) =>
        renderer
          .element(host)
          .insertBefore(input, renderer.element(host).firstChild),
      () => ed.focusHeld(h),
      (t) => {
        try {
          const n = ed.held(h);
          if (n) ed.setComment(n, t);
        } catch (err) {
          ed.lastError = (err as Error).message;
        }
      }
    );
  }

  /** a box for a new element at `index` of `slot`, shown by `put`; focus goes to `anchor` first */
  function insertBox(
    slot: Slot,
    index: number,
    anchor: BNode,
    put: (input: Field) => void,
    pasted?: { text: string; message: string }
  ): void {
    ed.say("inserting.  Use Enter to save, and Alt-Q to cancel");
    const a = ed.hold(anchor);
    const sh = ed.holdSlot(slot);
    const slotNow = (): Slot => {
      const sl = ed.heldSlot(sh);
      if (!sl)
        throw new Error(
          `node ${sh.ownerId} (${sh.ownerKind}) is no longer in the tree: look it up again after an edit`
        );
      return sl;
    };
    box(
      { action: "insert", target: a },
      pasted?.text ?? "",
      put,
      () => ed.focusHeld(a),
      (t) => {
        if (t.trim() === "") return;
        try {
          const had = slotNow().nodes.length;
          ed.insertText(slotNow(), index, t);
          // focus goes to the block that was inserted, as in the old editor (its edit's focus hint), so that a redo comes back to it too
          // (the slot is the one of the tree after the edit)
          const now = slotNow();
          const made =
            now.nodes.length > had
              ? now.nodes[index + (now.nodes.length - had) - 1]
              : null;
          if (made && made.kind !== "error") ed.focusDrawn(made);
          ed.say(ed.msg.inserted(t));
        } catch (e) {
          ed.lastError = (e as Error).message;
        }
      },
      !pasted,
      pasted?.text.includes("\n") ?? false,
      (t) => {
        const sl = ed.heldSlot(sh);
        return t.trim() === "" || !sl ? null : ed.refuseInsert(sl, index, t);
      },
      pasted?.message
    );
  }

  function siblingBox(
    node: BNode,
    after: boolean,
    pasted?: { text: string; message: string }
  ): void {
    let slot = ed.slotOfNode(node);
    let first = false; // (to the right of a call's function name: the first argument)
    if (slot && slot.kind === "one" && after && !slot.pieces) {
      const par = ed.parentOfNode(node);
      const k = par?.slots.indexOf(slot) ?? -1;
      const next = k < 0 ? undefined : par!.slots[k + 1];
      if (next?.kind === "list" && !next.pieces) {
        slot = next;
        first = true;
      }
    }
    if (!slot || slot.kind !== "list" || slot.pieces) return;
    // (a new sibling before a block that has a comment above it goes above the comment)
    const lead = after ? null : ed.commentOf(node);
    const i = first
      ? -1
      : slot.nodes.indexOf(lead && lead.to <= node.from ? lead : node);
    const el = renderer.element(node);
    // as in the old editor, Insert Left / Right also put the text cursor at the block's start / end
    ed.view.dispatch({
      selection: { anchor: after ? node.to : node.from },
    });
    insertBox(
      slot,
      after ? i + 1 : i,
      node,
      (input) => {
        if (node.parent && el.parentElement) {
          el.parentElement.insertBefore(input, after ? el.nextSibling : el);
        } else {
          // a root: the box goes inside its own element (the line belongs to CodeMirror)
          if (after) el.appendChild(input);
          else el.insertBefore(input, el.firstChild);
        }
      },
      pasted
    );
  }

  /** focus the first block that a top level insert wrote (as before) */
  /** after several blocks were written, the focus goes to the last, as in the old editor */
  function focusLast(r: { from: number; to: number }): void {
    const made = ed.roots().filter((n) => n.from >= r.from && n.to <= r.to);
    const last = made[made.length - 1];
    if (last && last.kind !== "error") ed.focusDrawn(last);
  }

  /**
   * Top level typing (the old editor's "quarantine"): text typed or pasted where no block is goes into a box at that place, and is
   * written, as one change, when it parses (Enter, or blur); text that does not parse is refused, as in any box. Escape discards it.
   */
  function pendingBox(
    from: number,
    to: number,
    text: string,
    message?: string
  ): void {
    let at = from;
    ed.say("inserting.  Use Enter to save, and Alt-Q to cancel");
    const host = ed.pendingHost(from);
    box(
      { action: "insert", target: null },
      text,
      (input) => host.appendChild(input),
      () => {
        at = ed.pendingAt() ?? at;
        ed.clearPending();
        // (a block takes focus, as when the old editor's quarantine closes; an editor with none keeps it itself)
        ed.focusEditor();
        // (a toggle to text mode can come before the blur that closes the box: the block readers throw there)
        if (ed.mode !== "blocks" || !ed.focusedNode()) view.focus();
      },
      (t) => {
        try {
          const r = ed.insertAt(at, t);
          focusLast(r);
          ed.say(ed.msg.inserted(t));
        } catch (e) {
          ed.lastError = (e as Error).message;
        }
      },
      false,
      text.includes("\n"),
      (t) => (t.trim() === "" ? null : ed.refuseAt(ed.pendingAt() ?? at, t)),
      message
    );
    void to;
  }
  ed.topLevelInput = (from, to, text, how) => {
    if (!(ed.mode === "blocks")) return;
    if (how === "paste" && text.trim() !== "") {
      // a paste that parses is committed at once (one undo step) and drawn; one that does not is shown in the box, red, with the message
      const message = ed.refuseAt(from, text);
      if (!message) {
        try {
          focusLast(ed.insertAt(from, text));
          ed.say(ed.msg.inserted(text));
          return;
        } catch (e) {
          ed.lastError = (e as Error).message;
        }
      }
      return pendingBox(from, to, text, message ?? undefined);
    }
    pendingBox(from, to, text);
  };

  /** focus the root with this id, as it is now (a collapse can move the focus, which closes an edit box and writes its text: the roots are new copies then) */
  function focusRoot(id: number): void {
    const r = ed.doc.byId.get(id);
    if (r) focusSoon(r);
  }
  type Handler = (node: BNode, e: KeyboardEvent, handled: () => void) => void;
  /* ---- selection by structure (grow / shrink / extend / select siblings): the selection is the set of block ids, as Space makes it */
  const shown = (n: BNode): boolean => drawable(n) && !hid(n);
  const inside = (n: BNode, anc: BNode): boolean => {
    for (let p: BNode | null = n; p; p = p.parent) if (p === anc) return true;
    return false;
  };
  const flat = (n: BNode): BNode[] => [
    n,
    ...kids(n)
      .filter((c) => c.kind !== "error")
      .flatMap(flat),
  ];
  /** select exactly these blocks, and what is inside them (one change) */
  const selectOnly = (nodes: BNode[]): void =>
    renderer.replaceSelection(nodes.flatMap(flat));
  /** the selected blocks, or the focused one when none is */
  const currentSelection = (n: BNode): BNode[] => {
    const sel = ed.selectedBlocks();
    return sel.length ? sel : [n];
  };
  const selectionKey = (): string =>
    ed
      .selectedBlocks()
      .map((b) => b.id)
      .join(",");
  /** the selections Alt-= grew from (Alt-- restores the last exactly); valid while the selection is what the last grow / shrink left */
  const growHistory = {
    stack: [] as number[][],
    at: "",
    push(prev: number[], now: string): void {
      this.stack.push(prev);
      this.at = now;
    },
    pop(now: string): number[] | null {
      if (!this.stack.length || this.at !== now) return null;
      return this.stack.pop()!;
    },
    clear(): void {
      this.stack = [];
    },
  };
  /** the siblings the eye sees (eye-siblings.ts), in this editor's blocks */
  const eye: EyeHost = {
    parentOf: (n) => n.parent,
    rangeOf: (n) => ({ from: n.from, to: n.to }),
    attached: hid,
    roots: () => ed.roots(),
    slice: (a, b) => view.state.sliceDoc(a, b),
    hidden: (n) => !drawable(n),
  };
  /** the outermost of the selected blocks (or the focused one), as a run of the siblings the eye sees: the list and the indices i..j; or why not */
  function runOf(n: BNode): { list: BNode[]; i: number; j: number } | string {
    const all = currentSelection(n);
    const cur = all
      .filter((c) => !all.some((o) => o !== c && inside(c, o)))
      .map((c) => outermost(eye, c));
    const list = siblingsAcross(eye, cur[0]);
    const idx = cur.map((c) => list.indexOf(c));
    if (idx.some((i) => i < 0)) return "The selection is not made of siblings";
    return { list, i: Math.min(...idx), j: Math.max(...idx) };
  }
  /** add the next (or previous) sibling the eye sees (across slots, within the brackets) to the selection; says why when it cannot */
  function extendBy(n: BNode, dir: 1 | -1): void {
    const run = runOf(n);
    if (typeof run === "string") return refuse("select-refused", run);
    const { list, i, j } = run;
    const add = extendTarget(eye, list, i, j, dir);
    if (typeof add === "string") return refuse("select-refused", add);
    const all = currentSelection(n);
    const cur = all.filter((c) => !all.some((o) => o !== c && inside(c, o)));
    selectOnly([...cur, add]);
  }
  /** all the siblings the eye sees between the same brackets as the focused block */
  function selectAround(n: BNode): void {
    const run = runOf(n);
    if (typeof run === "string") return refuse("select-refused", run);
    const { list, i, j } = run;
    if (list.length === 1)
      return refuse(
        "select-refused",
        "No siblings: this node is the only one here"
      );
    const [a, b] = siblingSpan(eye, list, i, j);
    if (a === b)
      return refuse(
        "select-refused",
        "No siblings inside these brackets: this node is the only one here"
      );
    if (a === i && b === j && ed.selectedBlocks().length)
      return refuse("select-refused", "The siblings are selected already");
    selectOnly(list.slice(a, b + 1));
  }
  /** the block that has exactly this range now (after a swap rewrote the text) */
  function blockAtRange(from: number, to: number): BNode | null {
    let c: BNode | undefined = ed
      .roots()
      .find((r) => r.from <= from && r.to >= to);
    while (c) {
      if (c.from === from && c.to === to) return c;
      c = kids(c).find((k) => k.from <= from && k.to >= to);
    }
    return null;
  }
  /** Alt-PageUp / Alt-PageDown: the selected blocks (the outermost of them), or the focused one, one place up or down among the siblings the eye sees (the text swaps across slots); a move that leaves more parse errors is taken back; the focus stays on the moved block */
  function moveSelected(n: BNode, dir: 1 | -1): void {
    if (refuseWhenDamaged(view.state, ed, "drop-refused")) return;
    const all = currentSelection(n);
    const cur = all
      .filter((c) => !all.some((o) => o !== c && inside(c, o)))
      .sort((a, b) => a.from - b.from);
    const info: MoveInfo = {
      slotOf: (x) => ed.slotOfNode(x),
      attached: (x) => ed.isAttachedComment(x),
      range: (x) => ({ from: x.from, to: x.to }),
      between: (a, b) => view.state.sliceDoc(a, b),
      eye,
      openBody: (x) => isOpenBody(ed.options.table, x),
    };
    const ids = cur.map((c) => c.id);
    const keep = n.id;
    const wasSelected = ed.selectedBlocks().length > 0;
    const ranges = cur.map((c) => ({ from: c.from, to: c.to }));
    const focusFrom = n.from - cur[0].from;
    const focusLen = n.to - n.from;
    let moved = null as { shift: number | null } | null;
    let threw: unknown = null;
    const stayed = runGuarded(
      view,
      (st) => ed.errorCount(st),
      () => {
        try {
          moved = moveNodesBy(ed, info, cur, dir);
        } catch (e) {
          threw = e;
        }
      }
    );
    if (threw) {
      refuse(
        "drop-refused",
        threw instanceof Error ? threw.message : "Cannot move"
      );
      return;
    }
    if (!moved) return;
    if (!stayed) {
      refuse("paste-refused", "That would leave text that does not parse");
      return;
    }
    ed.say(dir < 0 ? "Moved up" : "Moved down");
    if (moved.shift !== null) {
      const sh = moved.shift;
      const now = ranges
        .map((r) => blockAtRange(r.from + sh, r.to + sh))
        .filter((b): b is BNode => !!b);
      if (now.length) {
        if (wasSelected) selectOnly(now);
        const f = blockAtRange(
          ranges[0].from + sh + focusFrom,
          ranges[0].from + sh + focusFrom + focusLen
        );
        focusSoon(f ?? now[0]);
      }
      return;
    }
    const now = ed.doc.byId.get(keep) ?? ed.doc.byId.get(ids[ids.length - 1]);
    if (now) focusSoon(now);
  }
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
      const r = rootsOf(n).id;
      ed.collapseAll(true);
      focusRoot(r);
    },
    expandAll: (n, _e, handled) => {
      handled();
      const r = rootsOf(n).id;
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
      const r = rootsOf(n).id;
      ed.collapseRoot(rootsOf(n), true);
      focusRoot(r);
    },
    expandRoot: (n, _e, handled) => {
      handled();
      const r = rootsOf(n).id;
      ed.collapseRoot(rootsOf(n), false);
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
    pasteBefore: () => {
      pasteBefore = true;
    },
    paste: () => {
      pasteBefore = false;
    },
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
      const r = rootsOf(n);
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
  let pasteBefore = false;

  /* ---- clipboard */

  let clip = "";
  let clipItems: string[] = [];
  const active = (e: Event): BNode | null => {
    const t = e.target as Element | null;
    if (!t || !t.closest || t.closest(".blocks-edit")) return null;
    return renderer.nodeOf(t);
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
      // CHANGED from the old editor, which says "Nothing selected" without a sound (thirteenth round, the owner): cut takes only the
      // selected blocks, and with none it says so, beeps, and does nothing (the clipboard and the text stay as they are, no history entry)
      e.preventDefault();
      e.stopPropagation();
      ed.say("Nothing selected");
      beep("cut-nothing");
      return;
    }
    const nodes = takes(node);
    if (!nodes.length) return;
    if (cut && refuseWhenDamaged(view.state, ed, "paste-refused")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    clipItems = copyNodes(ed, nodes, cut);
    clip = clipItems.join("\n");
    d.text = clip; // (the old editor's log keeps what was copied: "CLIP")
    e.clipboardData?.setData("text/plain", clip);
    e.preventDefault();
    e.stopPropagation();
    if (cut) {
      ed.clearSelection();
      ed.removeNodes(nodes, true);
    }
  }
  function onPaste(e: ClipboardEvent, d: Record<string, unknown>): void {
    const node = active(e);
    if (!node) return;
    const text = e.clipboardData?.getData("text/plain") || clip;
    e.preventDefault();
    e.stopPropagation();
    if (!text.trim()) return;
    const before = pasteBefore;
    pasteBefore = false;
    if (refuseWhenDamaged(view.state, ed, "paste-refused")) return;
    d.text = text;
    d.before = before;
    // text that does not parse opens a box at the place the paste would have gone (the box is the feedback: no beep)
    const items = clipItems.length > 1 && text === clip ? clipItems : [text];
    const over = renderer.isSelected(node);
    try {
      const message = ed.refusePaste(node, items, before, over);
      if (message) {
        const pasted = { text: items.join("\n"), message };
        ed.clearSelection();
        if (over || ed.isBlank(node)) editAll(node, pasted);
        else siblingBox(node, !before, pasted);
        if (open) return;
        throw new Error("no box");
      }
    } catch {
      // (nowhere for it to go: the paste below says so)
    }
    try {
      // the focused block is selected (or inside a selected one): the paste REPLACES that block (the old editor's Case 1, `ReplaceNodeTarget`:
      // only the focused block, not the other selected ones; the whole selection is cleared afterwards; one undo step; nothing is announced)
      if (renderer.isSelected(node)) {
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
  // keyboard focus: the copy is the editor's when the focus is in a block, as a copy of a selection that starts in the editor's own lines)
  const onOutsideEv = (e: Event) => {
    const t = e.target as Node | null;
    const a = dom.ownerDocument.activeElement;
    if (!t || dom.contains(t) || !a || !dom.contains(a)) return;
    if (a.closest(".blocks-edit") || (t as Element).closest?.(".cm-editor"))
      return; // (a box of ours, or the copy of another editor)
    (e.type === "cut" ? onCutEv : onCopyEv)(e);
  };
  const onPasteEv = (e: Event) => {
    const d: Record<string, unknown> = {};
    ed.act(
      "paste",
      active(e),
      d,
      () => onPaste(e as ClipboardEvent, d),
      () => !d.text
    );
  };

  /* ---- drag and drop (pointer events: mouse, finger, pen) */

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
  const doc = dom.ownerDocument;
  const rootsOf = (n: BNode): BNode => {
    let r = n;
    while (r.parent) r = r.parent;
    return r;
  };

  /** what a drop at (x, y) would mean: a gap, a blank or a value, or bare whitespace; anything else (a compound block outside its gaps, even a top-level one) is not a target, as in the old editor */
  function targetAt(
    x: number,
    y: number,
    nodeId: number | null
  ): { target: AnyTarget; mark: Element | null } | null {
    const el = doc.elementFromPoint(x, y);
    const can = el?.closest(".TrashCan");
    if (can) return { target: { trash: can }, mark: can };
    if (!el || !dom.contains(el)) return null;
    const gap = renderer.gapOf(el);
    if (gap && gap.slot.pieces) return null;
    if (gap) return { target: gap, mark: el.closest(".blocks-gap") as Element };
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
    const root = rootsOf(hit);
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
    const el = doc.elementFromPoint(e.clientX, e.clientY);
    return !!el && dom.contains(el);
  };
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
  /** a small label that follows the pointer, above a finger (so that the finger does not hide it); it takes no pointer events, so it never swallows `elementFromPoint` */
  function moveGhost(d: TDrag): void {
    if (!d.ghost) return;
    d.ghost.style.left = `${d.cx + (d.touch ? 0 : 14)}px`;
    d.ghost.style.top = `${d.cy + (d.touch ? -52 : 14)}px`;
  }
  /** while a finger drags: the holes (what a drop can replace) get a class, so that they can grow to a finger-sized target (a language's hole is a literal that says `...`, not a kind of its own) */
  // (remembered, not looked up: an element that CodeMirror took out of the page during the drag (a scroll, a collapse) is kept by the renderer and drawn again later, and must not come back marked)
  const holeMarked = new Set<Element>();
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
   * Auto-scroll (ninth round; the old editor has none). While a drag is on, a pointer within 40 px of an edge of the editor's scroller moves it;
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
      doc.addEventListener("contextmenu", noScroll, true);
      doc.addEventListener("selectstart", noScroll, true);
    }
    const g = doc.createElement("div");
    g.className = "blocks-drag-ghost";
    g.textContent = d.name;
    g.setAttribute("aria-hidden", "true");
    (doc.body ?? dom).appendChild(g);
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
    doc.removeEventListener("contextmenu", noScroll, true);
    doc.removeEventListener("selectstart", noScroll, true);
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
    (doc.body ?? dom).appendChild(box);
    return box;
  }
  function moveBlockGhost(d: Drag, x: number, y: number): void {
    if (!d.ghost || !d.grab) return;
    d.ghost.style.left = `${x - d.grab.dx}px`;
    d.ghost.style.top = `${y - d.grab.dy - (d.touch ? 60 : 0)}px`;
  }
  function begin(d: Drag): void {
    open?.commit();
    d.on = true;
    d.ghost = makeBlockGhost(d);
    moveBlockGhost(d, d.x, d.y);
    dom.classList.add("blocks-dragging");
    for (const g of d.group)
      renderer.elementOf(g)?.classList.add("blocks-drag-source");
    if (d.touch) {
      dom.classList.add("blocks-touch-drag");
      markHoles(true);
      doc.addEventListener("contextmenu", noScroll, true);
      doc.addEventListener("selectstart", noScroll, true);
    }
  }
  function clearDrag(): void {
    const grown = !!drag?.on && drag.touch;
    if (!tdrag?.on) auto.stop();
    if (drag?.timer) clearTimeout(drag.timer);
    doc.removeEventListener("contextmenu", noScroll, true);
    doc.removeEventListener("selectstart", noScroll, true);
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
    const touch = e.pointerType === "touch";
    drag = {
      touch,
      timer: null,
      nodeId: node.id,
      group:
        renderer.isSelected(node) && ed.selectedBlocks().length
          ? ed.selectedBlocks().map((n) => n.id)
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
          if (to && "trash" in to) {
            // the blocks go (with their comments) in one step, as a cut does
            const typing = doc.activeElement;
            if (typing instanceof HTMLElement && typing.matches(".blocks-edit"))
              typing.blur();
            ed.clearSelection();
            ed.removeNodes(
              nodesOf(d.group.filter((g) => renderer.elementOf(g))),
              true
            );
            // (a finger's long press focuses no block: with nothing focused afterwards, focus goes to the block that had it last, or the first)
            if (!doc.activeElement || doc.activeElement === doc.body)
              ed.focusEditor();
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
        }
      );
    } else clearDrag();
  }
  function onCancel(): void {
    clearDrag();
  }

  function onClick(e: MouseEvent): void {
    const t0 = e.target as Element;
    const touch0 = (e as PointerEvent).pointerType === "touch";
    if (swallowClick || t0.closest?.(".blocks-edit")) return clicked(e);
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
    if (swallowClick) {
      swallowClick = false;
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
    const again = touch && pressedFocused;
    pressedFocused = false;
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
  dom.addEventListener("copy", onCopyEv, true);
  dom.addEventListener("cut", onCutEv, true);
  doc.addEventListener("copy", onOutsideEv, true);
  doc.addEventListener("cut", onOutsideEv, true);
  dom.addEventListener("paste", onPasteEv, true);
  dom.addEventListener("pointerdown", onDown as EventListener, true);
  return {
    edit: editLeaf,
    beginTemplateDrag,
    search,
    detach() {
      ed.topLevelInput = null;
      open?.cancel();
      search.close();
      help?.close();
      doc.removeEventListener("touchmove", holdScroll, true);
      doc.removeEventListener("keydown", onEscape, true);
      auto.stop();
      dom.removeEventListener("keydown", onKeyGuarded, true);
      dom.removeEventListener("click", onClick, true);
      dom.removeEventListener("dblclick", onDblClick, true);
      dom.removeEventListener("copy", onCopyEv, true);
      dom.removeEventListener("cut", onCutEv, true);
      doc.removeEventListener("copy", onOutsideEv, true);
      doc.removeEventListener("cut", onOutsideEv, true);
      dom.removeEventListener("paste", onPasteEv, true);
      dom.removeEventListener("pointerdown", onDown as EventListener, true);
      clearDrag();
      tdone();
    },
  };
}
