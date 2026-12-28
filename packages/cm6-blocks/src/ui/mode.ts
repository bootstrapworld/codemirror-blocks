/*
 * The text/blocks toggle of the old editor: its button (`.blocks-toggle-btn`, "Switch to text mode" / "Switch to blocks mode"), the
 * classes the editor's element carries (`Editor`, and `blocks` or `text`), the toolbar that closes in text mode, and the dialog that explains why a
 * text that does not parse cannot be shown as blocks. The switch itself is `ed.setMode` (lezer-view.ts); the animation is morph.ts.
 *
 *   const toggle = mountModeToggle(ed, element);   // element: what holds the editor, and (optionally) a `.toolbar-pane` child
 *   toggle.destroy();
 */
import { uiWords, type UiWords } from "../feedback/messages";
import { inAnyMode } from "../editor/lezer-view";
import type { EditorInternals } from "../editor/internals";
import type { BlockEditor } from "../editor/api";
import {
  endMorph,
  morphing,
  switchWithMorph,
  lookOf,
  type Look,
  type OutlineBox,
  type OutlineSource,
} from "./morph";
import type { BNode } from "../model/types";
import { focusedElement, rememberFocus } from "../draw/focus";
import { injectBeside } from "../draw/sheets";
import { modalOpen, trapTab } from "./modal";
import type { Mode } from "../editor/mode-state";

export interface ModeToggleOptions {
  /** the button cycles text -> structured -> blocks -> text (stage A of cm6-plain-mode.md); without it, the old pair: text <-> blocks (structured goes to blocks) */
  cycle?: boolean;
  /**
   * The structures are drawn as boxes too, which grow from their extent in the text to the rectangle of their block, taking its look
   * (and back) while the words float. A function: asked at each switch (a page can turn it on and off). Default on; `false` is the morph of the words alone.
   */
  outlines?: boolean | (() => boolean);
}

export interface ModeToggle {
  readonly button: HTMLButtonElement;
  /** the same as pressing the button */
  toggle(): void;
  destroy(): void;
}

/** the dialog "Could not convert to Blocks": modal, closed by Escape or its button, and the focus goes back to where it was */
export function openModeError(
  host: HTMLElement,
  message: string,
  done: () => void,
  { t, lang }: UiWords
): { close(): void } {
  const doc = host.ownerDocument;
  const giveBack = rememberFocus(host);
  const box = doc.createElement("div");
  box.className = "blocks-help blocks-mode-error";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", t("Could not convert to Blocks"));
  if (lang) box.lang = lang;
  box.tabIndex = -1;
  const h = doc.createElement("h2");
  h.textContent = t("Could not convert to Blocks");
  const p = doc.createElement("p");
  p.textContent = message;
  const close = doc.createElement("button");
  close.textContent = t("Close");
  close.className = "closeDialog";
  box.append(h, p, close);
  let open = true;
  let release = (): void => {};
  const finish = (): void => {
    if (!open) return;
    open = false;
    release();
    box.remove();
    giveBack();
    done();
  };
  close.addEventListener("click", finish);
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    trapTab(box, e);
    if (e.key === "Escape") {
      e.preventDefault();
      finish();
    }
  });
  host.appendChild(box);
  release = modalOpen(box, finish);
  close.focus();
  return { close: finish };
}

/** the class a node's block is built with (render.ts) */
const classOf = (n: BNode): string =>
  `blocks-node blocks-${n.kind} ${n.slots.length ? "blocks-compound" : "blocks-value"}`;

/** where the structures of `ed` are, in text and in blocks (morph.ts): the nodes in view, parents before children */
function outlineSource(
  ed: BlockEditor,
  looks: Map<string, Look>
): OutlineSource {
  // (the toggle is a part of the editor: it reads what a page cannot)
  const inner = ed as EditorInternals;
  const { view, renderer } = inner;
  const walk = (
    rootsOnly: boolean,
    keep: (n: BNode) => boolean,
    box: (n: BNode, depth: number, leaf: boolean) => OutlineBox | null
  ): OutlineBox[] => {
    const out: OutlineBox[] = [];
    const visit = (n: BNode, depth: number): void => {
      if (n.kind === "error") return;
      const kids = n.slots.flatMap((sl) => sl.nodes);
      if (n.kind !== "program") {
        if (!keep(n)) return;
        const b = box(n, depth, kids.length === 0);
        if (b) out.push(b);
        depth++;
      }
      if (!rootsOnly) for (const c of kids) visit(c, depth);
    };
    for (const r of inAnyMode(inner).roots()) visit(r, 0);
    return out;
  };
  return {
    text(rootsOnly) {
      // (the text has no blocks drawn: the look of each kind is read from a hidden block of the class that kind is built with, see render.ts)
      const probe = view.dom.ownerDocument.createElement("span");
      Object.assign(probe.style, {
        position: "absolute",
        visibility: "hidden",
        pointerEvents: "none",
      });
      probe.setAttribute("aria-hidden", "true");
      view.dom.appendChild(probe);
      const lookFor = (n: BNode): Look => {
        const cls = classOf(n);
        let l = looks.get(cls);
        if (!l) {
          probe.className = cls;
          looks.set(cls, (l = lookOf(probe)));
        }
        return l;
      };
      const vp = view.viewport;
      const doc = view.state.doc;
      const out = walk(
        rootsOnly,
        (n) => n.to >= vp.from && n.from <= vp.to,
        (n, depth, leaf) => {
          const a = view.coordsAtPos(n.from, 1);
          const b = view.coordsAtPos(n.to, -1);
          if (!a || !b) return null;
          let left = a.left;
          let right = b.left;
          const top = a.top;
          const bottom = b.bottom;
          if (b.top > a.top + (a.bottom - a.top) / 2) {
            // (several lines: from the start to the end of the first line, and the indent of the last)
            const first = view.coordsAtPos(doc.lineAt(n.from).to, -1);
            const last = doc.lineAt(n.to);
            const indent = /^\s*/.exec(last.text)![0].length;
            const c = view.coordsAtPos(last.from + indent, 1);
            if (first) right = Math.max(right, first.left);
            if (c) left = Math.min(left, c.left);
          }
          return {
            id: n.id,
            depth,
            leaf,
            look: lookFor(n),
            rect: {
              left,
              top,
              width: Math.max(1, right - left),
              height: Math.max(1, bottom - top),
            },
          };
        }
      );
      probe.remove();
      return out;
    },
    blocks(rootsOnly) {
      return walk(
        rootsOnly,
        (n) => renderer.has(n),
        (n, depth, leaf) => {
          const el = renderer.elementOf(n.id);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return null;
          // (remembered: the text has no blocks, and its boxes take the look the blocks of their kind had last)
          looks.set(classOf(n), lookOf(el));
          return {
            id: n.id,
            depth,
            leaf,
            el,
            rect: {
              left: r.left,
              top: r.top,
              width: r.width,
              height: r.height,
            },
          };
        }
      );
    },
  };
}

/**
 * The button and the classes for `ed`, in `root`. Pressing the button switches the mode with the words floating (morph.ts); a switch to blocks that
 * the text does not allow opens the dialog with the parser's message, and the editor stays in text mode. A mode switched in code (`ed.setMode`)
 * is followed by the button and the classes, without the animation.
 */
export function mountModeToggle(
  ed: BlockEditor,
  root: HTMLElement,
  options: ModeToggleOptions = {}
): ModeToggle {
  const cycle = !!options.cycle;
  const outlinesOn = (): boolean =>
    typeof options.outlines === "function"
      ? options.outlines()
      : (options.outlines ?? true);
  /** the look of the blocks of each kind, as last seen (for the outlines of the text) */
  const looks = new Map<string, Look>();
  const doc = root.ownerDocument;
  const button = doc.createElement("button");
  button.className = "blocks-toggle-btn btn btn-default btn-sm";
  button.type = "button";
  const icon = doc.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  const title = doc.createElement("span");
  title.className = "btn-title screenreader-only";
  button.append(icon, title);
  root.classList.add("Editor");
  root.insertBefore(button, root.firstChild);
  injectBeside(root, ed.view.dom);
  let dialog: { close(): void } | null = null;

  /** the mode a press leads to */
  const nextOf = (m: Mode): Mode =>
    cycle
      ? m === "text"
        ? "structured"
        : m === "structured"
          ? "blocks"
          : "text"
      : m === "blocks"
        ? "text"
        : "blocks";
  const show = (mode: Mode): void => {
    root.classList.toggle("blocks", mode === "blocks");
    root.classList.toggle("text", mode === "text");
    root.classList.toggle("structured", mode === "structured");
    const next = nextOf(mode);
    icon.textContent =
      next === "text"
        ? "✏️"
        : next === "structured"
          ? "\u{1F9E9}"
          : "\u{1F9F1}";
    const words = uiWords(ed);
    title.textContent = words.t(`Switch to ${next} mode`);
    if (words.lang) button.lang = words.lang;
    // (the toolbar of a text is closed: not heard, not reached)
    const pane = root.querySelector(":scope > .toolbar-pane");
    if (pane) {
      pane.setAttribute("aria-hidden", String(mode !== "blocks"));
      pane.toggleAttribute("inert", mode !== "blocks");
    }
  };
  show(ed.mode);
  const stopModes = ed.onModeChange(show);
  const relabel = (): void => show(ed.mode);
  const editor = ed.view.dom;
  editor.addEventListener("blocks-locale", relabel);
  const stopListening = (): void => {
    stopModes();
    editor.removeEventListener("blocks-locale", relabel);
  };

  const toggle = (): void => {
    const next = nextOf(ed.mode);
    const toBlocks = next === "blocks";
    const problem = toBlocks ? ed.modeProblem() : null;
    if (problem) {
      // (a program that is not one cannot be made blocks, and says so at once)
      if (dialog) return;
      dialog = openModeError(root, problem, () => (dialog = null), uiWords(ed));
      return;
    }
    // (the morph is between text and blocks, and between structured and blocks; text <-> structured is at once)
    if (ed.mode !== "blocks" && !toBlocks) {
      ed.setMode(next);
      return;
    }
    switchWithMorph(root, toBlocks, () => ed.setMode(next) === null, {
      scroller: ed.view.scrollDOM,
      lines: ed.view.contentDOM,
      ...(root.contains(ed.view.dom) ? {} : { apart: ed.view.dom }),
      anchor: {
        save() {
          const { view } = ed;
          const pad = view.documentPadding.top;
          const top = view.scrollDOM.scrollTop;
          const b = view.lineBlockAtHeight(top - pad);
          const off = b.top + pad - top;
          const pos = b.from;
          // (the program may be replaced by a shorter one while the switch runs: Pyret seed 28269)
          return () =>
            view.lineBlockAt(Math.min(pos, view.state.doc.length)).top +
            pad -
            off;
        },
      },
      ...(outlinesOn() ? { outlines: outlineSource(ed, looks) } : {}),
    });
  };
  let press: Event | null = null;
  const onPress = (e: Event): void => void (press = e);
  const onClick = (): void => {
    // (Safari does not focus a button that is clicked, and the press took the focus from the editor: it is on the page body then, or on the
    // editor's text if the editor has updated since and found its focus lost. Chrome puts it on the button; so does this, so that the
    // keyboard goes on from the toolbar and is never lost on the page. A page that prevents the press keeps the focus where it is)
    const a = focusedElement(root);
    const took = !!press && !press.defaultPrevented;
    press = null;
    if (
      !a ||
      a === doc.body ||
      a === doc.documentElement ||
      (took && focusedElement(ed.view.dom) === ed.view.contentDOM)
    )
      button.focus();
    // (a press while the toolbar is still opening makes the switch that is on its way, at once, and that is all it does)
    if (morphing() && endMorph()) return;
    toggle();
  };
  button.addEventListener("mousedown", onPress);
  button.addEventListener("click", onClick);
  return {
    button,
    toggle,
    destroy() {
      stopListening();
      button.removeEventListener("mousedown", onPress);
      button.removeEventListener("click", onClick);
      dialog?.close();
      button.remove();
      endMorph();
    },
  };
}
