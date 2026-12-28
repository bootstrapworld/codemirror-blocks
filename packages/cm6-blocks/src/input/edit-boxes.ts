import { EditorView } from "@codemirror/view";
import type { Held, EditorInternals } from "../editor/internals";
import { LOCKED } from "../editor/atomic-lock";
import { focusedElement, hidesField, innermostFocused } from "../draw/focus";
import { wordsOf } from "../language/comment-text";
import { phrase } from "../feedback/messages";
import { commandOf } from "./keys";
import type { BNode, Slot } from "../model/types";

/** an edit box's element */
export type Field = HTMLInputElement | HTMLTextAreaElement;

/** what the user does that can move the focus: a mouse press moves it to what is under the pointer, and the click that ends it moves it again */
const GESTURES = ["keydown", "mousedown", "click"] as const;

/** what the edit boxes need from the interaction layer */
export interface EditBoxHost {
  ed: EditorInternals;
  /** focus a block, scrolling it into view first if it is not drawn */
  focusSoon(n: BNode): void;
}

/**
 * The edit boxes: the box of a leaf (and of a whole block: edit all), of a comment, of a new element of a list or a sibling, and the pending
 * box of text typed at the top level. One box is open at a time; it writes its text on Enter or blur and is cancelled by Escape. Text that
 * does not parse is refused: the box stays open, red, its title the message.
 */
export function createEditBoxes(host: EditBoxHost) {
  const { ed, focusSoon } = host;
  const { view, renderer } = ed;
  const dom = view.dom;
  let open: { cancel(): void; commit(): void; stays(): boolean } | null = null;
  type Log = {
    action: string;
    /** the block the box belongs to (held by id: an edit elsewhere may copy it or take it away) */
    target: Held | null;
    /** Enter on an empty box commits (the comment box: emptying it removes the comment, a feature of this editor) */
    emptyEnterCommits?: boolean;
    /** the comment key in the box writes the text and closes it, then calls this (the box of a block's next comment) */
    next?: () => void;
  };
  const insertingLabel = (): string =>
    phrase(ed.msg, "inserting.  Use Enter to save, and Alt-Q to cancel");

  /**
   * No other box may open: the text of the open one is refused, and opening another would throw it away. The box takes the focus instead, as
   * it does when the user goes to a block that opens none, and is scrolled back to when it is out of the page. Asked first by whatever opens a box, before it says or changes anything.
   */
  const refusedStays = (): boolean => !!open?.stays();

  /** a text box, placed by `put`; Enter or blur calls `commit(text)` (an empty text on blur does not), Escape or Alt-Q cancels */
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
    // a locked block (atomic-lock.ts) takes no box, so nothing can be typed into it, by the pointer or the keyboard
    const owner = log.target ? ed.held(log.target) : null;
    if (owner && renderer.isLocked(owner)) {
      ed.sound("beep", "paste-refused");
      ed.say(LOCKED);
      return;
    }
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
    /** why this text cannot be written (null: it can, or it is empty) */
    const refusalOf = (t: string): string | null =>
      t.trim() === "" ? null : (check?.(t) ?? null);
    const finish = (): void => {
      if (finished) return;
      finished = true;
      open = null;
      for (const type of GESTURES)
        dom.ownerDocument.removeEventListener(type, onGesture, true);
      line?.remove();
      input.remove();
      done();
      ed.remeasureHeights(); // (the block was taller with the box in it: the line numbers must follow)
    };
    /** the box could not be brought back: it must not keep every other one from opening */
    let unreachable = false;
    /**
     * Show the box, wherever it is, and give it the focus: a collapsed block around it is expanded, and one that was scrolled out of the page
     * is scrolled back to. False when there is no way to it.
     */
    const bringBack = (): boolean => {
      for (let n = target(); n; n = ed.parentOfNode(n))
        if (renderer.isCollapsed(n) && renderer.element(n).contains(input))
          ed.collapse(n, false);
      if (input.isConnected) {
        unreachable = false;
        input.focus();
        return true;
      }
      const at = log.target ? target()?.from : ed.pendingAt();
      if (unreachable || at === undefined || at === null) return false;
      // (the text has the focus until then: a block that loses it because it is scrolled away would be scrolled back to)
      view.contentDOM.focus({ preventScroll: true });
      view.dispatch({
        effects: EditorView.scrollIntoView(at, { y: "center" }),
      });
      const again = (left: number) => () => {
        if (finished) return;
        if (input.isConnected) input.focus();
        else if (left > 0) setTimeout(again(left - 1), 30);
        else unreachable = true;
      };
      setTimeout(again(5), 0);
      return true;
    };
    // (commit: what a drag does to an open box: what was typed is written first, as when the box loses focus)
    const self = {
      cancel: finish,
      commit: () => input.dispatchEvent(new FocusEvent("blur")),
      stays: (): boolean => {
        if (finished) return false;
        const message = refusalOf(input.value);
        if (!message) return false;
        if (!input.classList.contains("blocks-error")) refuse(message);
        return bringBack();
      },
    };
    input.addEventListener("keydown", ((e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter" && !(multiline && e.shiftKey)) {
        e.preventDefault();
        const t = input.value;
        const message = refusalOf(t);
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
      } else if (log.next && commandOf(e, false) === "editComment") {
        e.preventDefault();
        const t = input.value;
        finish();
        if (dead()) return;
        ed.act(log.action, target(), { how: "next", text: t }, () => commit(t));
        log.next();
      }
    }) as EventListener);
    /**
     * A box whose text is refused keeps the focus. But not from another editor's box, and not twice in a row: when both sides take the
     * focus back at once (a refused box in each of two editors, a page that keeps the focus in a field of its own), it goes to and fro
     * without end and the page is frozen. Whoever takes it from the box right after the box took it back may have it, unless the user did
     * something in between: a quick press and its click, or two quick Tabs, each take the focus, and the box takes it back each time. (Only
     * what the user does counts, not an event a script makes: a script could go on without end.)
     */
    let tookBackAt = -Infinity;
    const onGesture = (e: Event): void => {
      if (e.isTrusted) tookBackAt = -Infinity;
    };
    for (const type of GESTURES)
      dom.ownerDocument.addEventListener(type, onGesture, true);
    const takeFocusBack = (): void => {
      if (finished || !input.isConnected) return;
      const a = innermostFocused(dom);
      if (a?.classList.contains("blocks-edit") && !view.dom.contains(a)) return;
      if (performance.now() - tookBackAt < 100) return;
      tookBackAt = performance.now();
      input.focus();
    };
    // (blur commits, as in the old editor, unless the text is empty: that cancels. Focus goes where the click put it)
    const onBlur = (e: Event): void => {
      if (finished) return;
      const t = input.value;
      const to = (e as FocusEvent).relatedTarget as HTMLElement | null;
      const message = refusalOf(t);
      if (message) {
        refuse(message);
        queueMicrotask(takeFocusBack);
        return;
      }
      const write = (): void => {
        finish();
        if (t.trim() !== "" && !dead())
          ed.act(log.action, target(), { how: "blur", text: t }, () =>
            commit(t)
          );
      };
      // (a field that cannot be named here gets the focus from the browser when the blur is over, unless the focus was moved during it)
      if (to && !dom.contains(to) && hidesField(to))
        return ed.leaveFocus(write);
      write();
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
      const nowhere = (): boolean => {
        const a = focusedElement(dom);
        return !a || a === dom.ownerDocument.body;
      };
      if (seen && !input.isConnected && nowhere()) {
        input.dispatchEvent(new FocusEvent("blur"));
        // (the box is closed or refused: the focus is not left on the page body, it stays in the editor, as Chromium leaves it)
        if (nowhere()) view.contentDOM.focus({ preventScroll: true });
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
    if (refusedStays()) return;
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
        input.setAttribute(
          "aria-label",
          ed.msg.editing(ed.language.describe(node))
        );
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
    if (refusedStays()) return;
    ed.focusDrawn(node);
    node = ed.doc.byId.get(node.id) ?? node;
    const el = renderer.element(node);
    if (!el.isConnected) return;
    const initial = ed.copyText(node);
    const h = ed.hold(node);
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
      return { v, snippet: ed.reindentText(v, n.from) + tail, node: n };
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

  /**
   * Shift-Ctrl-]: a box for the comment of a block (the old editor's "Edit Comment"). A block can have several (one above it, one after it on
   * its line): the box is for the one at `which`, and the same key in it saves it and goes on to the next, after the last one to the first
   */
  function editComment(node: BNode, which = 0): void {
    if (refusedStays()) return;
    if (ed.language.table.noComments) return ed.say(ed.msg.noComments);
    // (a comment block is its own comment: the same box, on the words, and emptying it removes the block)
    const commented = node.kind === "comment" ? node : ed.commentHost(node);
    if (renderer.isCollapsed(commented)) ed.collapse(commented, false);
    const own = node.kind === "comment" ? [node] : ed.commentsOf(commented);
    const c = own[which] as BNode | undefined;
    const at = own.length > 1 ? { n: which + 1, count: own.length } : undefined;
    const raw = c ? view.state.doc.sliceString(c.from, c.to) : "";
    const words = c ? wordsOf(ed.language.table, raw) : "";
    ed.say(
      c
        ? ed.msg.editingComment(words, at)
        : "adding a comment.  Use Enter to save, and Alt-Q to cancel"
    );
    const h = ed.hold(commented);
    /** the box is closed and its text written: on to the next comment (an emptied one is gone, and the next has its place) */
    const next = (): void => {
      const n = ed.held(h);
      const left = n ? ed.commentsOf(n).length : 0;
      if (n && left)
        editComment(n, (left < own.length ? which : which + 1) % left);
    };
    box(
      {
        action: "comment",
        target: h,
        emptyEnterCommits: true,
        ...(at ? { next } : {}),
      },
      words,
      (input) => {
        input.setAttribute(
          "aria-label",
          c
            ? ed.msg.editingComment(words, at)
            : phrase(
                ed.msg,
                "adding a comment.  Use Enter to save, and Alt-Q to cancel"
              )
        );
        renderer
          .element(commented)
          .insertBefore(input, renderer.element(commented).firstChild);
      },
      () => ed.focusHeld(h),
      (t) => {
        try {
          const n = ed.held(h);
          if (n) ed.setComment(n, t, which);
        } catch (err) {
          ed.lastError = (err as Error).message;
        }
      },
      true,
      // (an input would drop the line breaks, and leaving the box would write that)
      words.includes("\n")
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
    if (refusedStays()) return;
    if (!ed.hasPlace(slot)) {
      ed.sound("beep", "paste-refused");
      ed.say("There is no place for a block here");
      return;
    }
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
      (input) => {
        input.setAttribute("aria-label", insertingLabel());
        put(input);
      },
      () => {
        ed.clearPending(); // (the box beside a root)
        ed.focusHeld(a);
      },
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

  /**
   * A box between the top-level blocks is in the tree, but in no item of it, and WebKit then takes the tree for none (editor/tree-role.ts). It
   * looks for the word `presentation` only; what has the focus stays a text box, there and in the other browsers.
   */
  function putInText(holder: HTMLElement, input: Field): void {
    input.setAttribute("role", "presentation");
    holder.appendChild(input);
  }

  function siblingBox(
    node: BNode,
    after: boolean,
    pasted?: { text: string; message: string }
  ): void {
    if (refusedStays()) return;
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
    // (not a comment that is in no list: it is no place in this one)
    const own = after ? null : ed.commentOf(node);
    const lead = own && slot.nodes.includes(own) ? own : null;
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
          // a root: the box is beside it, as a widget in the text (the line belongs to CodeMirror). In the block it would look like a new
          // part of it
          const holder = ed.pendingHost(after ? node.to : node.from);
          holder.setAttribute("data-id", String(node.id)); // (see the renderer's `nodeOf`)
          putInText(holder, input);
        }
      },
      pasted
    );
  }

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
    if (refusedStays()) return;
    let at = from;
    ed.say("inserting.  Use Enter to save, and Alt-Q to cancel");
    const holder = ed.pendingHost(from);
    box(
      { action: "insert", target: null },
      text,
      (input) => {
        input.setAttribute("aria-label", insertingLabel());
        putInText(holder, input);
      },
      () => {
        at = ed.pendingAt() ?? at;
        ed.clearPending();
        // (a block takes focus, as when the old editor's quarantine closes; an editor with none keeps it itself)
        ed.focusEditor();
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
  return {
    editLeaf,
    editAll,
    editComment,
    insertBox,
    siblingBox,
    focusRoot,
    /** an edit box is open */
    isOpen: (): boolean => !!open,
    /** write the open box's text (before a drag starts, say) */
    commitOpen: (): void => open?.commit(),
    cancelOpen: (): void => open?.cancel(),
  };
}
