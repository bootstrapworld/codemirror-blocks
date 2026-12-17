/*
 * The soak runner's jsdom engine (scripts/soak.js, spec/soak.test.ts): one sequence of steps (spec/soak-gen.ts) through the editor's real API and
 * its key handlers, with the invariants checked after EVERY step. `runJsdom` returns the first violation, or null.
 */
import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { EditorView, lineNumbers, runScopeHandlers } from "@codemirror/view";
import { walk } from "../src/model/doc";
import {
  createBlockEditor,
  EditorInternals,
  InternalOptions,
  structureOf,
} from "../src/editor/lezer-view";
import { checkBlockEditor, divergences } from "../src/editor/check";
import type { BNode, Slot } from "../src/model/types";
import { removeOracle, LANGS, shape } from "./steps";
import { a11yProblems, focusProblem } from "./soak-dom";
import { chordMatches, commandOf } from "../src/input/keys";
import { FIX_ERRORS } from "../src/input/edit-guard";
import { keysNodes, keysProbe } from "./keys-probe";
import { foldProblem, lockedOf, pageExtensions, lockSome } from "./soak-page";
import { collapsedField } from "../src/editor/id-state";
import { foldEffect, unfoldEffect } from "@codemirror/language";
import { settleFolds } from "../src/editor/fold-sync";
import { asiHazard, selectionIsStructuralText, sameAtoms } from "./keys-atoms";
import {
  at,
  chordInit,
  chordOf,
  defaultEditor,
  mulberry32,
  EDITING_KEYS,
  FOLD_KEYS,
  SILENT_IN_BLOCKS,
  STRICT_KEYS,
  KeyPress,
  SELECTING_KEYS,
  EditorChoice,
  makeSequence,
  Sequence,
  shrink,
  Step,
  Violation,
} from "./soak-gen";

const zeroRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  toJSON: () => ({}),
};
if (!Range.prototype.getClientRects)
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
if (!Range.prototype.getBoundingClientRect)
  Range.prototype.getBoundingClientRect = () => zeroRect as DOMRect;

/*
 * jsdom's focus() differs from Chrome's in one way that matters here: when a blur handler moves the focus itself (the edit box that commits
 * and writes the text when focus leaves it, then focuses the block at that place), Chrome keeps where the handler put it, and gives up the
 * move it was making when its target left the document; jsdom finishes the move and ends with the focus on a detached element (the page
 * body). Without this, every focus move out of an open box that rewrites its target is reported as a lost focus (soak, triage of round 38).
 */
{
  const realFocus = HTMLElement.prototype.focus;
  let depth = 0;
  let inner: HTMLElement | null = null;
  const focusing = (el: HTMLElement, args: Parameters<typeof realFocus>) => {
    if (depth === 0) inner = null;
    depth++;
    try {
      realFocus.apply(el, args);
    } finally {
      depth--;
    }
    if (depth > 0) {
      inner = el;
      return;
    }
    const moved = inner as HTMLElement | null;
    inner = null;
    if (moved && moved !== el && moved.isConnected && !el.isConnected)
      realFocus.call(moved);
  };
  HTMLElement.prototype.focus = function (this: HTMLElement, ...args) {
    focusing(this, args);
  };
}

/** what a call may throw on purpose (the documented refusals of the editor's API): not a finding */
const REFUSALS =
  /cannot|can't|no place|inside|overlap|refus|only available|not between blocks|no closing bracket|does not go there|takes one block|needs a list|does not parse|would not parse|template string|no slot|not a list|unparse/i;

const mac = false;
function keyInit(spec: string): KeyboardEventInit & { key: string } {
  const parts = spec.split("+");
  let key = parts.pop() as string;
  if (spec.endsWith("++")) key = "+";
  const init: KeyboardEventInit & { key: string } = {
    key,
    bubbles: true,
    cancelable: true,
  };
  for (const m of parts) {
    if (m === "Shift") init.shiftKey = true;
    else if (m === "Alt") init.altKey = true;
    else if (m === "Control" || (m === "Mod" && !mac)) init.ctrlKey = true;
    else if (m === "Mod") init.metaKey = true;
  }
  if (key === "Space") init.key = " ";
  if (key === "[") init.code = "BracketLeft";
  if (key === "]") init.code = "BracketRight";
  return init;
}

const blocksOf = (ed: EditorInternals): BNode[] => {
  const o: BNode[] = [];
  ed.roots().forEach((r) =>
    walk(r, (n) => {
      if (n.kind !== "error") o.push(n);
    })
  );
  return o;
};
const treeShape = (ed: EditorInternals): string =>
  blocksOf(ed)
    .map((n) => `${n.kind}:${n.from}-${n.to}:${n.value ?? ""}`)
    .join("|");

/** where two tree shapes first differ: the blocks around it in each */
const firstDifference = (a: string, b: string): string => {
  const x = a.split("|");
  const y = b.split("|");
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  const near = (l: string[]) => l.slice(Math.max(0, i - 1), i + 2).join("|");
  return `first difference at block ${i} of ${x.length} and ${y.length}: ${near(x).slice(0, 160)} vs ${near(y).slice(0, 160)}`;
};

/** the options of the editor under test: the language's, and the sequence's choice (a record from before the choice has the old ones) */
export function editorOptions(
  base: InternalOptions,
  choice: EditorChoice
): InternalOptions {
  const extensions = [
    ...pageExtensions(choice),
    ...(choice.lineNumbers ? [lineNumbers()] : []),
    ...(choice.lineWrapping ? [EditorView.lineWrapping] : []),
  ];
  return {
    ...base,
    ...(extensions.length ? { extensions } : {}),
    ...(choice.collapseAll ? { collapseAll: true } : {}),
    ...(choice.reconcile ? {} : { reconcile: false }),
    ...(choice.anchors ? {} : { anchors: false }),
    ...(choice.fastErrors ? {} : { fastErrors: false }),
    ...(choice.skipRoots ? {} : { skipRoots: false }),
    ...(choice.activityLimit ? { activityLimit: choice.activityLimit } : {}),
    ...(choice.freshParseBelow === undefined
      ? {}
      : { freshParseBelow: choice.freshParseBelow }),
  };
}

export interface JsdomOptions {
  /** a step that takes longer than this (ms) is "stuck" */
  stepTimeoutMs?: number;
  /** check that undoing everything returns to the initial text, and redoing restores the end (default true) */
  undoAll?: boolean;
  /** invariants not to check (a known finding that hides others) */
  skip?: string[];
  /** called after each step (for debugging a failure by hand: what the text is, which mode) */
  onStep?: (i: number, step: Step, ed: EditorInternals) => void;
}

export function runJsdom(
  seq: Sequence,
  options: JsdomOptions = {}
): Violation | null {
  const L = LANGS[seq.language];
  const skip = new Set(options.skip ?? []);
  // (jsdom is very slow at the work a long document needs, such as one block that takes thousands of children, one at a time: about 14 s
  // for a 29 KB document, 0.2 s in Chromium. The limit grows with the size of the document, so that a real hang is still found)
  const stepTimeout =
    options.stepTimeoutMs ?? 10000 + 2 * (seq.code?.length ?? 0);
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const errors: string[] = [];
  const onError = (e: ErrorEvent) => errors.push(`uncaught: ${e.message}`);
  window.addEventListener("error", onError);
  const realError = console.error;
  const realWarn = console.warn;
  const collect =
    (kind: string) =>
    (...a: unknown[]) => {
      // (CMB6_SOAK_STACK=1: an Error is written with its stack, for a replay that needs to know where it was thrown)
      const text = a
        .map((x) =>
          x instanceof Error && process.env.CMB6_SOAK_STACK
            ? String(x.stack)
            : String(x)
        )
        .join(" ");
      if (!/Not implemented/.test(text))
        errors.push(
          `console.${kind}: ${text.slice(0, process.env.CMB6_SOAK_STACK ? 3000 : 300)}`
        );
    };
  console.error = collect("error");
  console.warn = collect("warn");
  let ed: EditorInternals | null = null;
  let freshHost: HTMLElement | null = null;
  const done = (v: Violation | null): Violation | null => {
    console.error = realError;
    console.warn = realWarn;
    window.removeEventListener("error", onError);
    try {
      ed?.destroy();
    } catch (_) {
      /* already broken: the violation is the report */
    }
    parent.remove();
    freshHost?.remove();
    return v;
  };
  try {
    ed = createBlockEditor(
      parent,
      seq.code,
      editorOptions(L.opts, seq.editor ?? defaultEditor("jsdom"))
    );
    if (seq.editor?.locks !== undefined)
      lockSome(ed.view, ed.roots(), mulberry32(seq.editor.locks));
  } catch (e) {
    return done({
      invariant: "exception",
      message: `creating the editor: ${(e as Error).message}`,
      step: -1,
      op: "create",
    });
  }
  const view = ed.view;
  const text = () => view.state.doc.toString();
  const inBlocks = () => ed!.mode === "blocks";
  const log: string[] = [];
  const press = (spec: string, target?: Element | null) => {
    const el =
      target ??
      view.dom.querySelector(".blocks-edit") ??
      (ed!.focusedNode() && ed!.renderer.element(ed!.focusedNode()!).isConnected
        ? ed!.renderer.element(ed!.focusedNode()!)
        : null) ??
      (document.activeElement && view.dom.contains(document.activeElement)
        ? document.activeElement
        : view.contentDOM);
    el.dispatchEvent(new KeyboardEvent("keydown", keyInit(spec)));
  };
  const box = (): HTMLInputElement | HTMLTextAreaElement | null =>
    view.dom.querySelector(".blocks-edit");
  const fill = (b: HTMLInputElement | HTMLTextAreaElement, v: string) => {
    b.value = v;
    b.dispatchEvent(new Event("input", { bubbles: true }));
  };
  /** an open box: type `t` into it, then Enter (accept) or Escape */
  const finishBox = (t: string, accept: boolean) => {
    const b = box();
    if (!b) return;
    fill(b, t);
    press(accept ? "Enter" : "Escape", b);
  };
  const nodeAt = (a: unknown): BNode | null => {
    const all = blocksOf(ed!);
    const i = at(a, all.length);
    return i < 0 ? null : all[i];
  };
  const listSlots = (): Slot[] =>
    blocksOf(ed!)
      .flatMap((n) => n.slots)
      .filter((s) => s.kind === "list" && !s.pieces);
  const gapOf = (
    a: unknown,
    b: unknown
  ): { slot: Slot; index: number } | null => {
    const ss = listSlots();
    const i = at(a, ss.length);
    if (i < 0) return null;
    return {
      slot: ss[i],
      index: Math.floor(Number(b) * (ss[i].nodes.length + 1)),
    };
  };

  // (a page that locks blocks refuses the undo of an edit inside one: the history does not go back to the start)
  let noUndoCheck = seq.editor?.locks !== undefined;
  /** the texts of the locked blocks before the step (null: not to be held, as a step that goes through text mode may change them) */
  let lockBefore: string[] | null = null;
  /** the collapsed blocks that spanned lines before the step */
  let foldedBefore: Set<number> | null = null;
  let armed = false;
  const toolbarOk = false;

  /** the mode switch of a step; the old editor's rule: blocks mode after text edits starts the history over (the undo-all check is then off) */
  const switchMode = (to: "text" | "blocks"): void => {
    const before = undoDepth(view.state);
    ed!.setMode(to);
    if (before > 0 && undoDepth(view.state) === 0) noUndoCheck = true;
  };
  /** a copy, cut or paste event as the browser sends it for Mod+c, Mod+x and Mod+v; returns the text a copy or cut put on the clipboard */
  const clipEvent = (
    el: Element,
    type: "copy" | "cut" | "paste",
    text = ""
  ): string => {
    const e = new Event(type, { bubbles: true, cancelable: true }) as Event & {
      clipboardData: unknown;
    };
    let out = "";
    e.clipboardData = {
      getData: () => text,
      setData: (_: string, v: string) => (out = v),
      clearData: () => undefined,
    };
    el.dispatchEvent(e);
    return out;
  };

  /** a violation found inside a step (the invariants of `keys`): reported by the next check, whatever the step threw */
  let found: { invariant: string; message: string } | null = null;
  const restoreMode = (to: string): void => {
    if (ed!.mode === to) return;
    if (to === "blocks") switchMode("blocks");
    else if (to === "text") switchMode("text");
    else ed!.setMode("structured");
  };
  /**
   * A `keys` step in the current mode (structured or blocks): the presses are KeyboardEvents built from the shared table's chords
   * (`chordOf`, `chordInit`: a Mac's Option values for some, plain ones for the others, never a hand-written key), and after each press:
   * only a move changes the text; a press that did nothing said why; a command that selects selects whole nodes; grow then shrink gives the
   * selection back; an accepted move keeps the multiset of leaf texts and a program that parsed parsing. At the end: the focus is in the editor,
   * and undoing what the step did restores the text exactly (redo gives it back).
   */
  const runKeys = (s: Step, structured: boolean): void => {
    const nodes = () => keysNodes(ed!, structured);
    if (structured) {
      const len = view.state.doc.length;
      view.dispatch({
        selection: {
          anchor: Math.min(len, Math.floor(Number(s.a) * (len + 1))),
        },
      });
      view.focus();
    } else {
      const n = nodeAt(s.a);
      if (!n) return;
      ed!.focusNode(n);
      // (a block inside a collapsed one cannot take the focus: nothing to press on)
      if (ed!.focusedNode() !== n) return;
    }
    const snap = () => {
      const r = view.state.selection.main;
      return {
        text: text(),
        sel: structured ? [r.from, r.to] : [...ed!.selection()],
        focus: structured ? null : ed!.focusedNode(),
        said: JSON.stringify(ed!.said),
        folds: view.dom.querySelectorAll(
          '[aria-expanded="false"], .cm-foldPlaceholder'
        ).length,
      };
    };
    type Snap = ReturnType<typeof snap>;
    const sameSel = (a: unknown[], b: unknown[]): boolean =>
      a.length === b.length && a.every((x, i) => x === b[i]);
    const target = (): Element => {
      if (structured) return view.contentDOM;
      const fn = ed!.focusedNode();
      const el = fn ? ed!.renderer.element(fn) : null;
      if (el && el.isConnected) return el;
      return document.activeElement && view.dom.contains(document.activeElement)
        ? document.activeElement
        : view.contentDOM;
    };
    const fail = (message: string): void => {
      found = found ?? { invariant: "keys", message };
    };
    const textStart = text();
    const depth = undoDepth(view.state);
    let growFrom: Snap | null = null;
    for (const p of (s.presses as KeyPress[]) ?? []) {
      // (CodeMirror reads the DOM again when a key arrives, and jsdom's selection API is not the page's: a caret it has no selection for reads as
      // the start of the text. The press is the person's next key, so the editor is let to settle first. Harness, seed 17808269)
      (
        view as unknown as { observer?: { forceFlush?: () => void } }
      ).observer?.forceFlush?.();
      const before = snap();
      const cmd = p.c;
      let chord: string | null = null;
      let init: KeyboardEventInit;
      if (cmd === "noise") init = { key: p.k ?? "F13", code: p.k ?? "F13" };
      else {
        chord = chordOf(p, structured, mac);
        if (!chord) continue;
        init = chordInit(chord, p.o);
      }
      const ev = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      });
      const where = `${structured ? "structured" : "block"} mode on ${structured ? JSON.stringify(view.state.doc.sliceString(Math.max(0, view.state.selection.main.from - 6), view.state.selection.main.to + 6)) : (before.focus?.kind ?? "no focus") + (before.sel.length ? ` with ${before.sel.length} selected` : "")}, ${cmd} ${chord ?? p.k} ${p.o ? "(Option values)" : "(plain values)"}`;
      // (the fold keys are CodeMirror's, not the shared table's: block mode's own matcher says which command they are)
      const wanted: Record<string, string> = {
        foldAt: "foldBlock",
        unfoldAt: "unfoldBlock",
        foldAll: "collapseAll",
        unfoldAll: "expandAll",
      };
      const ok = !chord
        ? true
        : FOLD_KEYS.includes(cmd)
          ? structured || commandOf(ev, true) === wanted[cmd]
          : chordMatches(chord, ev);
      if (!ok) {
        fail(`${where}: the chord does not match its own event (harness)`);
        return;
      }
      const editing = EDITING_KEYS.includes(cmd);
      const probeBefore = keysProbe(ed!, structured);
      const damaged = probeBefore.damaged;
      target().dispatchEvent(ev);
      const after = snap();
      const textSame = after.text === before.text;
      // a parse error is damage: a tree edit (a move) is refused, announced, and changes neither the text nor the selection
      if (damaged && editing && (structured || before.focus !== null)) {
        const said = ed!.said;
        if (
          !textSame ||
          !sameSel(before.sel, after.sel) ||
          said[said.length - 1] !== FIX_ERRORS
        ) {
          fail(
            `${where}: a move in a damaged document was not refused (text ${textSame ? "same" : "changed"}, announced ${JSON.stringify(said[said.length - 1])})`
          );
          return;
        }
        continue;
      }
      if (!editing && !textSame) {
        fail(`${where}: the text changed`);
        return;
      }
      const selSame =
        sameSel(before.sel, after.sel) &&
        before.focus === after.focus &&
        before.folds === after.folds;
      if (
        chord &&
        !FOLD_KEYS.includes(cmd) &&
        (structured ||
          (STRICT_KEYS ? true : !SILENT_IN_BLOCKS.includes(cmd))) &&
        (structured || before.focus !== null || before.sel.length > 0) &&
        textSame &&
        selSame &&
        after.said === before.said
      ) {
        fail(`${where}: nothing changed and nothing was announced`);
        return;
      }
      if (
        structured &&
        (SELECTING_KEYS.includes(cmd) || (editing && !textSame)) &&
        !selSame
      ) {
        const [from, to] = after.sel as number[];
        if (to > from) {
          const rs = nodes();
          // (a swap across slots can leave the selection on text that is no node: a form keyword, a function's header)
          const headWord = selectionIsStructuralText(
            view.state.doc.toString(),
            from,
            to
          );
          // (a comment is a block the move can leave selected, which `nodes()` here does not list)
          const isComment = /^(\/\/|\/\*|#|;)/.test(
            view.state.doc.sliceString(from, to)
          );
          if (
            !headWord &&
            !isComment &&
            (!rs.some((r) => r.from === from) || !rs.some((r) => r.to === to))
          ) {
            fail(
              `${where}: the selection ${from}-${to} ${JSON.stringify(view.state.doc.sliceString(from, to).slice(0, 60))} is not whole nodes`
            );
            return;
          }
        }
      }
      if (growFrom && cmd === "shrink" && !sameSel(growFrom.sel, after.sel)) {
        fail(`${where}: shrink after grow did not give the selection back`);
        return;
      }
      growFrom =
        cmd === "grow" && !sameSel(before.sel, after.sel) ? before : null;
      if (editing && !textSame) {
        const probeAfter = keysProbe(ed!, structured);
        if (
          (cmd === "moveUp" || cmd === "moveDown") &&
          probeAfter.comments !== probeBefore.comments &&
          // (text that glues: `#;` comments out what the move puts next to it, a `|` opens a symbol: the words that are comments change)
          !asiHazard(seq.language, before.text, after.text) &&
          probeBefore.problem === null &&
          // (a comment the text before read as no comment, in the error recovery of text such as `  #c\n gelse:(x)`: now it is read as one)
          !(probeBefore.comments === "" && probeAfter.comments !== "")
        ) {
          fail(
            `${where}: the move lost, copied or changed a comment: ${JSON.stringify(probeBefore.comments.split("\u0001"))} became ${JSON.stringify(probeAfter.comments.split("\u0001"))} (text ${JSON.stringify(before.text.slice(0, 200))} -> ${JSON.stringify(after.text.slice(0, 200))})`
          );
          return;
        }
        if (
          probeAfter.leaves !== probeBefore.leaves &&
          !sameAtoms(
            before.text,
            after.text,
            probeBefore.roots,
            probeAfter.roots,
            probeBefore.rootsShareLine,
            // (a program that does not parse is read in pieces, and a move puts other pieces together: words glue or part)
            probeBefore.problem !== null ||
              asiHazard(seq.language, before.text, after.text),
            probeBefore.statementsShareLine
          )
        ) {
          {
            let d = 0;
            while (d < before.text.length && before.text[d] === after.text[d])
              d++;
            fail(
              `${where}: the move changed the nodes' texts, from character ${d}: ${JSON.stringify(before.text.slice(Math.max(0, d - 30), d + 70))} became ${JSON.stringify(after.text.slice(Math.max(0, d - 30), d + 70))} (whole: ${JSON.stringify(before.text.length < 400 ? before.text : "")} -> ${JSON.stringify(after.text.length < 400 ? after.text : "")})`
            );
          }
          return;
        }
        if (probeBefore.problem === null && ed!.modeProblem() !== null) {
          fail(`${where}: the move broke a program that parsed`);
          return;
        }
      }
    }
    if (!view.dom.contains(document.activeElement)) {
      fail(
        `the focus left the editor after ${structured ? "structured" : "block"} mode keys`
      );
      return;
    }
    const textEnd = text();
    const steps = undoDepth(view.state) - depth;
    // (a page that locks blocks refuses the undo of an edit that its ranges have grown over: the history does not go back)
    if (textEnd !== textStart && steps > 0 && seq.editor?.locks === undefined) {
      for (let k = 0; k < steps; k++) undo(view);
      if (text() !== textStart)
        fail(
          `undo of the keys did not restore the text\n${textStart.slice(0, 200)}\n---\n${text().slice(0, 200)}`
        );
      for (let k = 0; k < steps; k++) redo(view);
      if (text() !== textEnd) fail("redo of the keys did not restore the edit");
    }
  };

  const exec = (s: Step): void => {
    const blocks = inBlocks();
    switch (s.op) {
      case "focus": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (n) ed!.focusNode(n);
        return;
      }
      case "key": {
        if (!blocks && !/^Mod\+/.test(String(s.key))) return;
        press(String(s.key));
        return;
      }
      case "editBox":
      case "typeIntoBlock": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (!n) return;
        ed!.focusNode(n);
        press(s.op === "editBox" ? "Enter" : String(s.text)[0]);
        finishBox(String(s.text), !!s.accept);
        return;
      }
      case "comment": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (!n) return;
        ed!.focusNode(n);
        press("Control+Shift+]");
        finishBox(String(s.text), !!s.accept);
        return;
      }
      case "collapse": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        // (a page with CodeMirror's folding: half of the collapses are a fold of the gutter's kind, which must collapse the block the same)
        if (
          n &&
          n.slots.length &&
          seq.editor?.folding &&
          (Number(s.a) * 7) % 1 < 0.5
        ) {
          const line = view.state.doc.lineAt(n.from);
          const to =
            Math.min(n.to, view.state.doc.length) -
            (")]}".includes(text()[n.to - 1] ?? "") ? 1 : 0);
          // (only a block that can be collapsed has a fold that means anything: a page that folds a range that is no block's is its own)
          const was = ed!.renderer.isCollapsed(n);
          ed!.collapse(n, true);
          const foldableNow = ed!.renderer.isCollapsed(n);
          ed!.collapse(n, was);
          if (to > line.to && foldableNow) {
            const r = { from: line.to, to };
            view.dispatch({
              effects: s.on ? foldEffect.of(r) : unfoldEffect.of(r),
            });
            return;
          }
        }
        if (n && n.slots.length) ed!.collapse(n, !!s.on);
        return;
      }
      case "collapseAll":
        if (blocks) ed!.collapseAll(!!s.on);
        return;
      case "toggleMode": {
        switchMode(blocks ? "text" : "blocks");
        return;
      }
      case "brokenText": {
        // text mode, broken syntax at a place of the text, then back to blocks (refused while it does not parse: the editor stays in text mode)
        if (blocks) switchMode("text");
        const len = view.state.doc.length;
        const from = Math.min(len, Math.floor(Number(s.a) * (len + 1)));
        view.dispatch({
          changes: { from, insert: (s.nl ? "\n" : "") + String(s.w) },
        });
        if (s.back) switchMode("blocks");
        return;
      }
      case "structuredType": {
        // structured mode: typed characters (mid-edit: anything goes), or a COMPLETE gesture (paste, cut, deletion of a range), which must
        // not leave more parse errors than it found (repaired or refused)
        if (blocks) switchMode("text");
        ed!.setMode("structured");
        const len = view.state.doc.length;
        const from = Math.min(len, Math.floor(Number(s.a) * (len + 1)));
        const to = Math.min(len, from + Number(s.len));
        view.dispatch({ selection: { anchor: from, head: to } });
        const before = structureOf(ed!).errorCount(view.state);
        const text = String(s.w);
        if (s.how === "type") {
          for (const c of text) {
            const r = view.state.selection.main;
            const hs = view.state.facet(EditorView.inputHandler);
            if (
              !hs.some((h) =>
                h(view, r.from, r.to, c, () => view.state.update({}))
              )
            )
              view.dispatch({
                changes: { from: r.from, to: r.to, insert: c },
                selection: { anchor: r.from + 1 },
                userEvent: "input.type",
              });
          }
          return;
        }
        if (s.how === "backspace") {
          runScopeHandlers(
            view,
            new KeyboardEvent("keydown", { key: "Backspace" }),
            "editor"
          );
          return;
        }
        if (s.how === "paste")
          view.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + text.length },
            userEvent: "input.paste",
          });
        else if (to > from)
          view.dispatch({
            changes: { from, to },
            userEvent: s.how === "cut" ? "delete.cut" : "delete.selection",
          });
        const after = structureOf(ed!).errorCount(view.state);
        if (after > before)
          throw new Error(
            `structured gesture ${String(s.how)} left ${after} parse errors, was ${before}`
          );
        return;
      }
      case "structuredEdit": {
        // structured mode, structural edits of whole sibling nodes: a program that parsed still parses (a wrap is typed text: mid-edit),
        // and undoing the steps the edit made restores the text exactly (redo gives the edit back)
        if (blocks) switchMode("text");
        ed!.setMode("structured");
        const host = structureOf(ed!).host;
        const nodes: BNode[] = [];
        const walkAll = (n: BNode): void => {
          if (
            n.kind !== "program" &&
            n.kind !== "error" &&
            n.kind !== "comment" &&
            host.slotOf(view.state, n) &&
            !host.attached(n)
          )
            nodes.push(n);
          n.slots.forEach((sl) => sl.nodes.forEach(walkAll));
        };
        host.roots(view.state).forEach(walkAll);
        if (!nodes.length) return;
        const pickAt = (x: number): BNode[] => {
          const first =
            nodes[Math.min(nodes.length - 1, Math.floor(x * nodes.length))];
          const sibs = host
            .slotOf(view.state, first)!
            .nodes.filter((m) => nodes.includes(m));
          const i = sibs.indexOf(first);
          return sibs.slice(i, i + Number(s.n));
        };
        const select = (ns: BNode[]): void => {
          const a = host.rangeOf(view.state, ns[0])!;
          const b = host.rangeOf(view.state, ns[ns.length - 1])!;
          view.dispatch({ selection: { anchor: a.from, head: b.to } });
        };
        select(pickAt(Number(s.a)));
        // (a node with no text, the blank of an empty list `[]`, is a caret: ordinary text, where Delete may take a bracket alone: not what these edits are about)
        if (view.state.selection.main.empty) return;
        const textBefore = view.state.doc.toString();
        const depth = undoDepth(view.state);
        const errsBefore = structureOf(ed!).errorCount(view.state);
        const dom = view.contentDOM;
        const what = String(s.what);
        const selBefore = view.state.selection.main;
        const saidBefore = ed!.said.length;
        const refusable = ["delete", "cut", "moveUp", "moveDown"].includes(
          what
        );
        const key = (k: string, alt = false): void => {
          runScopeHandlers(
            view,
            new KeyboardEvent("keydown", { key: k, altKey: alt }),
            "editor"
          );
        };
        if (what === "delete") key("Delete");
        else if (what === "cut") clipEvent(dom, "cut");
        else if (what === "cutPaste" || what === "copyPaste") {
          const clip = clipEvent(dom, what === "cutPaste" ? "cut" : "copy");
          // (the caret goes after a node chosen by `b`, in the text as it is now)
          const at = host.nodeAt(
            view.state,
            Math.floor(Number(s.b) * view.state.doc.length)
          );
          const r = at && host.rangeOf(view.state, at);
          view.dispatch({
            selection: { anchor: r ? r.to : view.state.doc.length },
          });
          clipEvent(dom, "paste", clip);
        } else if (what === "pasteOver") {
          const clip = clipEvent(dom, "copy");
          select(pickAt(Number(s.b)));
          clipEvent(dom, "paste", clip);
        } else if (what === "moveUp") key("PageUp", true);
        else if (what === "moveDown") key("PageDown", true);
        else {
          const r = view.state.selection.main;
          const hs = view.state.facet(EditorView.inputHandler);
          hs.some((h) =>
            h(view, r.from, r.to, "(", () => view.state.update({}))
          );
        }
        const textAfter = view.state.doc.toString();
        const errsAfter = structureOf(ed!).errorCount(view.state);
        if (errsBefore > 0 && refusable) {
          const m = view.state.selection.main;
          const said = ed!.said;
          if (
            textAfter !== textBefore ||
            m.anchor !== selBefore.anchor ||
            m.head !== selBefore.head ||
            said.length <= saidBefore ||
            said[said.length - 1] !== FIX_ERRORS
          )
            throw new Error(
              `structured ${what} in a damaged document was not refused (text ${textAfter === textBefore ? "same" : "changed"}, announced ${JSON.stringify(said[said.length - 1])})`
            );
          return;
        }
        if (what !== "wrap" && errsBefore === 0 && errsAfter > 0)
          throw new Error(
            `structured ${what} broke a program that parsed (${errsAfter} errors)`
          );
        const steps = undoDepth(view.state) - depth;
        if (textAfter !== textBefore && steps > 0) {
          for (let k = 0; k < steps; k++) undo(view);
          if (view.state.doc.toString() !== textBefore)
            throw new Error(
              `structured ${what}: undo did not restore the text\n${textBefore}\n---\n${view.state.doc.toString()}`
            );
          for (let k = 0; k < steps; k++) redo(view);
          if (view.state.doc.toString() !== textAfter)
            throw new Error(
              `structured ${what}: redo did not restore the edit`
            );
        }
        return;
      }
      case "keys": {
        // the shared keyboard commands in block mode or structured mode, then the mode of before again
        const prevMode = ed!.mode;
        const wantStructured = s.mode === "structured";
        if (wantStructured) {
          if (blocks) switchMode("text");
          ed!.setMode("structured");
          if (ed!.mode !== "structured") {
            restoreMode(prevMode);
            return;
          }
        } else {
          if (ed!.mode !== "blocks") switchMode("blocks");
          if (ed!.mode !== "blocks") {
            restoreMode(prevMode);
            return;
          }
        }
        try {
          runKeys(s, wantStructured);
        } finally {
          restoreMode(prevMode);
        }
        return;
      }
      case "undoRun":
        for (let k = 0; k < Number(s.n); k++) (s.redo ? redo : undo)(view);
        return;
      case "collapseBurst": {
        if (!blocks) return;
        for (let k = 0; k < Number(s.n); k++) {
          const n = nodeAt((Number(s.a) + k * 0.137) % 1);
          if (n && n.slots.length) ed!.collapse(n, !!s.on);
        }
        return;
      }
      case "collapseAllThen":
        if (!blocks) return;
        ed!.collapseAll(!!s.on);
        exec({ op: "editBox", a: s.a, text: s.text, accept: s.accept });
        return;
      case "multiSelect": {
        if (!blocks) return;
        let last: BNode | null = null;
        for (let k = 0; k < Number(s.n); k++) {
          const n = nodeAt((Number(s.a) + k * 0.137) % 1);
          if (n && ed!.toggleSelect(n) === "selected") last = n;
        }
        if (!last) return;
        // (the node as the editor holds it now: a later toggle may have drawn the tree again, and `last` is then a node of an older state. Seeds 43074, 498603)
        let now = null as BNode | null;
        const lastId = last.id;
        for (const r of ed!.roots())
          walk(r, (q) => void (q.id === lastId && (now = q)));
        if (!now) return; // (a toggle after it took it out of the tree)
        last = now;
        ed!.focusNode(last);
        // (`last` is a node of the state before the focus drew the tree again: the one with its id now, or the editor itself. Seeds 43074, 498603)
        const lastId2 = last.id;
        const el = (): Element => {
          const f = ed!.focusedNode();
          if (f) return ed!.renderer.element(f);
          let again = null as BNode | null;
          for (const r of ed!.roots())
            walk(r, (q) => void (q.id === lastId2 && (again = q)));
          return again ? ed!.renderer.element(again) : view.dom;
        };
        if (s.then === "delete") {
          press("Delete");
        } else {
          // cut / copy and paste through the clipboard events the browser sends for Mod+x, Mod+c and Mod+v
          const out = clipEvent(el(), s.then === "copyPaste" ? "copy" : "cut");
          if (s.then !== "delete" && out) {
            ed!.clearSelection();
            const n = nodeAt(s.b);
            if (n) {
              ed!.focusNode(n);
              clipEvent(el(), "paste", out);
            }
          }
        }
        return;
      }
      case "commentNear": {
        if (!blocks) return;
        const all = blocksOf(ed!);
        const comments = all
          .map((n, i) => (n.kind === "comment" ? i : -1))
          .filter((i) => i >= 0);
        let n: BNode | null;
        if (comments.length) {
          const c = comments[at(s.a, comments.length)];
          n = all[Math.max(0, Math.min(all.length - 1, c + Number(s.dir)))];
        } else n = nodeAt(s.a);
        if (!n) return;
        ed!.focusNode(n);
        press("Control+Shift+]");
        finishBox(String(s.text), !!s.accept);
        return;
      }
      case "pasteMulti": {
        // (the same as a paste at the top level: `topLevelType` with several forms)
        exec({ ...s, op: "topLevelType", how: "paste" });
        return;
      }
      case "undo":
        undo(view);
        return;
      case "redo":
        redo(view);
        return;
      case "search": {
        if (!blocks) return;
        press("F3");
        const dlg = document.querySelector(".blocks-search");
        const input = dlg?.querySelector(
          "input[type=text]"
        ) as HTMLInputElement | null;
        if (input) {
          fill(input, String(s.text));
          press("Enter", input);
          if (s.next)
            press(
              "PageDown",
              ed!.focusedNode()
                ? ed!.renderer.element(ed!.focusedNode()!)
                : view.contentDOM
            );
          press("Escape", input);
        }
        return;
      }
      case "textEdit": {
        const len = view.state.doc.length;
        const from = Math.min(len, Math.floor(Number(s.a) * (len + 1)));
        const to = Math.min(len, from + Number(s.len));
        view.dispatch({ changes: { from, to, insert: String(s.w) } });
        return;
      }
      case "select": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (n) ed!.toggleSelect(n);
        return;
      }
      case "clearSelection":
        if (blocks) ed!.clearSelection();
        return;
      case "topLevelType": {
        if (!blocks) return;
        const len = view.state.doc.length;
        let pos = Math.min(len, Math.floor(Number(s.a) * (len + 1)));
        const start = pos;
        while (pos <= len && !ed!.isWhitespaceAt(pos)) pos++;
        if (pos > len) {
          pos = start;
          while (pos >= 0 && !ed!.isWhitespaceAt(pos)) pos--;
          if (pos < 0) return;
        }
        view.dispatch({
          changes: { from: pos, insert: String(s.text) },
          userEvent: s.how === "paste" ? "input.paste" : "input.type",
        });
        ed!.flushTopLevel();
        const b = view.dom.querySelector(
          ".blocks-pending .blocks-edit"
        ) as HTMLInputElement | null;
        if (b) {
          fill(b, String(s.text));
          press(s.accept ? "Enter" : "Escape", b);
        }
        return;
      }
      // ---- the API ----
      case "insertText": {
        if (!blocks) return;
        const g = gapOf(s.a, s.b);
        if (g) ed!.insertText(g.slot, g.index, String(s.text));
        return;
      }
      case "removeNode": {
        if (!blocks) return;
        const lists = listSlots().filter((q) => q.nodes.length);
        const q = lists[at(s.a, lists.length)];
        if (!q) return;
        const n =
          q.nodes[
            Math.floor(Number(s.b ?? s.a) * q.nodes.length) % q.nodes.length
          ];
        removeOracle(
          ed!,
          [n],
          log,
          seq.language !== "scheme" && seq.language !== "wescheme",
          () => ed!.removeNode(n)
        );
        return;
      }
      case "removeSelection": {
        if (!blocks) return;
        const sel = ed!.selectedBlocks().filter((n) => n.slot);
        if (sel.length)
          removeOracle(
            ed!,
            sel,
            log,
            seq.language !== "scheme" && seq.language !== "wescheme",
            () => ed!.removeNodes(sel)
          );
        return;
      }
      case "moveNode": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        const g = gapOf(s.b, s.a);
        if (n && g) ed!.moveNode(n, g);
        return;
      }
      case "moveSelection": {
        if (!blocks) return;
        const sel = ed!.selectedBlocks();
        const g = gapOf(s.a, s.a);
        if (sel.length && g) ed!.moveNodes(sel, g);
        return;
      }
      case "pasteText": {
        if (!blocks) return;
        ed!.pasteText(nodeAt(s.a), String(s.text), !!s.before);
        return;
      }
      case "replaceText": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (n) ed!.replaceText(n, String(s.text));
        return;
      }
      case "replaceWithTexts": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (n) ed!.replaceWithTexts(n, s.texts as string[]);
        return;
      }
      case "insertTemplate": {
        if (!blocks) return;
        const ts = ed!.templates();
        const t = ts[at(s.t, ts.length)];
        if (t) ed!.insertTemplate(t.name, nodeAt(s.a));
        return;
      }
      case "insertTemplateAt": {
        if (!blocks) return;
        const ts = ed!.templates();
        const t = ts[at(s.t, ts.length)];
        const g = gapOf(s.a, s.b);
        if (t && g) ed!.insertTemplateAt(t.name, g);
        return;
      }
      case "setComment": {
        if (!blocks) return;
        const n = nodeAt(s.a);
        if (n) ed!.setComment(n, String(s.text));
        return;
      }
      case "replaceDoc":
        view.dispatch({
          changes: {
            from: 0,
            to: view.state.doc.length,
            insert: String(s.text),
          },
          // (CodeMirror maps a range that lies inside the replaced text to one that ends before it starts, and its own Delete then throws:
          // a host that replaces the document sets the selection)
          selection: { anchor: 0 },
        });
        return;
      default:
        throw new Error(`unknown step ${s.op}`);
    }
  };

  /** the invariants; the first one that does not hold, else null */
  const checkAll = (): { invariant: string; message: string } | null => {
    if (errors.length) {
      const m = errors.splice(0).join(" | ");
      return { invariant: "exception", message: m };
    }
    // (a fold that CodeMirror drops, or a block the reparse lost, is mended a moment after the update: the check does not wait for the
    // microtask, which a synchronous sequence never reaches)
    if (seq.editor?.folding) for (let k = 0; k < 4; k++) settleFolds(view);
    if (inBlocks()) {
      const d0 = divergences.count;
      const problems = checkBlockEditor(ed!);
      // (the editor's own parse differs from a fresh one, in where Lezer puts a comment or after an error: then the blocks differ too)
      const diverged = divergences.count > d0;
      if (problems.length)
        return {
          invariant: "consistency",
          message: problems.slice(0, 3).join(" | "),
        };
      // the text read again from nothing gives the blocks that are shown
      const host = document.createElement("div");
      document.body.appendChild(host);
      freshHost = host;
      let fresh: EditorInternals | null = null;
      try {
        fresh = createBlockEditor(host, text(), L.opts);
        const a = treeShape(ed!);
        const b = treeShape(fresh);
        // (a text with a parse error, which a document cut from a real file can have: Lezer's incremental parse is not guaranteed to
        // recover from an error the way a fresh parse does, and the editor draws what its own tree gives: checkBlockEditor holds it to that)
        const clean =
          ed!.modeProblem() === null && fresh.modeProblem() === null;
        if (a !== b && !diverged && clean)
          return {
            invariant: "reparse",
            message: `the blocks differ from a fresh parse of the text ${JSON.stringify(text().slice(0, 80))}: ${firstDifference(a, b)}`,
          };
        // (forty-ninth round: with no error in either tree, a divergence can only be in where a comment sits, and the ranges of a statement
        // that takes the comment after it. Everything else, which block holds which, the kinds and the texts, is still a fresh parse's)
        if (a !== b && diverged && clean) {
          const loose = (x: EditorInternals): string =>
            JSON.stringify(
              x
                .roots()
                .filter((r) => r.kind !== "comment")
                .map((r) => shape(r, new Set()))
            );
          if (loose(ed!) !== loose(fresh))
            return {
              invariant: "reparse",
              message: `the blocks differ from a fresh parse of the text ${JSON.stringify(text().slice(0, 80))}, in more than where a comment sits: ${firstDifference(loose(ed!), loose(fresh))}`,
            };
        }
      } finally {
        fresh?.destroy();
        host.remove();
        freshHost = null;
      }
      // selection: every selected and focused block is in the tree
      const live = new Set<BNode>();
      ed!.roots().forEach((r) => walk(r, (n) => live.add(n)));
      const bad = ed!.selection().find((n) => !live.has(n));
      if (bad)
        return {
          invariant: "selection",
          message: `a selected ${bad.kind} [${bad.from},${bad.to}) is not in the tree`,
        };
      const fn = ed!.focusedNode();
      if (fn && !live.has(fn))
        return {
          invariant: "selection",
          message: `the focused ${fn.kind} [${fn.from},${fn.to}) is not in the tree`,
        };
      const a11y = a11yProblems();
      if (a11y.length) return { invariant: "a11y", message: a11y.join(" | ") };
      if (seq.editor?.locks !== undefined) {
        const now = lockedOf(view.state, ed!.roots());
        const want = new Set(now.map((n) => String(n.id)));
        const have = new Set(
          [...view.dom.querySelectorAll('[aria-readonly="true"]')].map(
            (e) => e.getAttribute("data-id") ?? ""
          )
        );
        // (a block that is not drawn, outside the viewport, has no element to mark)
        const off = [...want].filter(
          (i) =>
            !have.has(i) && view.dom.querySelector(`[data-id="${i}"]`) !== null
        );
        const extra = [...have].filter((i) => !want.has(i));
        if (off.length || extra.length)
          return {
            invariant: "lock-marks",
            message: `locked blocks without aria-readonly: ${off.length}; aria-readonly on blocks that are not locked: ${extra.length}`,
          };
        if (lockBefore) {
          // (the text of each is still in the document: an edit beside a locked block may make a reparse that reads it differently, so it need
          // not still be a block, but it is not written over)
          const doc = text();
          for (const t of lockBefore)
            if (!doc.includes(t))
              return {
                invariant: "lock-edit",
                message: `the text of a locked block, ${JSON.stringify(t.slice(0, 60))}, is gone from the document`,
              };
        }
      }
      if (seq.editor?.folding) {
        const fp = foldProblem(
          view.state,
          ed!.roots(),
          view.state.field(collapsedField),
          foldedBefore
        );
        if (fp) return { invariant: "fold-sync", message: fp };
      }
    }
    if (view.dom.contains(document.activeElement)) armed = true;
    if (armed) {
      const fp = focusProblem(toolbarOk);
      if (fp) return { invariant: "focus", message: fp };
    }
    return null;
  };

  const check = () => {
    const v = found ?? checkAll();
    found = null;
    return v && skip.has(v.invariant) ? null : v;
  };

  // ---- the sequence ----
  const initial = text();
  const first = check();
  if (first) return done({ ...first, step: -1, op: "initial" });
  for (let i = 0; i < seq.steps.length; i++) {
    const step = seq.steps[i];
    const t0 = Date.now();
    lockBefore =
      seq.editor?.locks !== undefined &&
      inBlocks() &&
      // (a step that goes through text or structured mode, which no lock holds, may change a locked block: the lock is of blocks mode)
      !["toggleMode", "brokenText", "textEdit"].includes(step.op) &&
      (step.mode === undefined || step.mode === "blocks")
        ? lockedOf(view.state, ed!.roots()).map((n) =>
            text().slice(n.from, n.to)
          )
        : null;
    foldedBefore = null;
    if (seq.editor?.folding && inBlocks()) {
      foldedBefore = new Set();
      const have = view.state.field(collapsedField);
      for (const r of ed!.roots())
        walk(r, (n) => {
          if (
            have.has(n.id) &&
            (n.slots.length > 0 || n.kind === "comment") &&
            text().slice(n.from, n.to).includes("\n")
          )
            foldedBefore!.add(n.id);
        });
    }
    try {
      exec(step);
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      if (!REFUSALS.test(msg))
        return done({
          invariant: "exception",
          message: `${msg}\n${((e as Error).stack ?? "")
            .split("\n")
            .slice(1, process.env.CMB6_SOAK_STACK ? 14 : 4)
            .join(" | ")}`,
          step: i,
          op: step.op,
        });
    }
    if (Date.now() - t0 > stepTimeout)
      return done({
        invariant: "stuck",
        message: `the step took ${Date.now() - t0} ms`,
        step: i,
        op: step.op,
      });
    options.onStep?.(i, step, ed);
    const v = check();
    if (v) return done({ ...v, step: i, op: step.op });
  }
  // ---- undo everything, redo everything ----
  if (options.undoAll !== false && !noUndoCheck) {
    const stop = view.dom.querySelector(".blocks-edit");
    if (stop) press("Escape", stop);
    ed.clearSelection?.();
    const final = text();
    // (a sequence that ends with an undo has a redo history of its own: redoing as many as were undone then reaches another state than the end)
    const redoLeft = redoDepth(view.state) > 0;
    let n = 0;
    while (undoDepth(view.state) > 0 && n < 1000) {
      undo(view);
      n++;
    }
    const undone = n;
    if (text() !== initial)
      return done({
        invariant: "undo-all",
        message: `undoing every step left ${JSON.stringify(text().slice(0, 80))}, not the start ${JSON.stringify(initial.slice(0, 80))}`,
        step: seq.steps.length,
        op: "undo-all",
      });
    // (as many as were undone: the sequence itself may have ended with an undo)
    for (let k = 0; k < undone && redoDepth(view.state) > 0; k++) redo(view);
    if (!redoLeft && text() !== final)
      return done({
        invariant: "redo-all",
        message: `redoing everything left ${JSON.stringify(text().slice(0, 80))}, not ${JSON.stringify(final.slice(0, 80))}`,
        step: seq.steps.length,
        op: "redo-all",
      });
    const v = check();
    if (v) return done({ ...v, step: seq.steps.length, op: "after undo/redo" });
  }
  return done(null);
}

/** a record of a failure (what a worker writes, what `--promote` replays) */
export interface SoakRecord extends Sequence {
  invariant: string;
  message: string;
  step: number;
  op: string;
  /** the number of steps the sequence had before it was shrunk */
  originalSteps: number;
}

/** run seed `seed`; on a violation, shrink the steps (same invariant) and return the record */
export async function soakSeed(
  seed: number,
  nSteps: number,
  opts: {
    language?: Sequence["language"];
    shrinkRuns?: number;
    motion?: boolean;
    skip?: string[];
  } = {}
): Promise<SoakRecord | null> {
  const seq = makeSequence("jsdom", seed, nSteps, opts);
  const v = runJsdom(seq, opts);
  if (!v) return null;
  let steps =
    v.step >= 0 && v.step < seq.steps.length
      ? seq.steps.slice(0, v.step + 1)
      : seq.steps;
  let found = v;
  const same = (c: Violation | null) => !!c && c.invariant === v.invariant;
  steps = await shrink(
    steps,
    async (cand) => {
      const c = runJsdom({ ...seq, steps: cand }, opts);
      if (same(c)) found = c!;
      return same(c);
    },
    opts.shrinkRuns ?? 60
  );
  // the violation of the shrunk steps is the one to report
  const last = runJsdom({ ...seq, steps }, opts);
  if (same(last)) found = last!;
  return { ...seq, steps, ...found, originalSteps: seq.steps.length };
}

/** replay a record: throws the violation's message (for the test `--promote` prints) */
export function replayJsdom(record: Sequence): void {
  const v = runJsdom(record);
  if (v)
    throw new Error(
      `${v.invariant} after step ${v.step} (${v.op}): ${v.message}`
    );
}
