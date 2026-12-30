/*
 * Stage E of doc/experiments/cm6-plain-mode.md: structural edits in structured mode (delete, cut, copy, paste, move of NODES). Each is an
 * ordinary text transaction made by the same editor functions block mode uses (`node-edit.ts` and the editor's `removeNodes`, `copyTexts`,
 * `replaceWithTexts`, `pasteTexts`, `pasteText`, `moveNodes`): the spacing, comment, separator and hole rules are block mode's. Only the
 * decision "which nodes" (a structural selection, or the caret) and the selection afterwards are structured mode's.
 *
 * THE RULE (documented, see also the doc's Stage E section):
 * - a STRUCTURAL SELECTION is a single selection range that is exactly sibling nodes (`wholeNodes`: what grow / select-node / extend /
 *   select-siblings leave). Delete / Backspace delete those nodes, cut / copy take them, paste replaces them, move moves them.
 * - anything else (a caret, a partial selection, several ranges) is ordinary text: Delete / Backspace / cut / copy are CodeMirror's, and
 *   stage D's empty-pair delete still applies.
 * - PASTE at a caret: the paste is structural when the caret is BETWEEN nodes (it is not inside or at the end of a token, a string or a
 *   comment: the character before it is not part of a leaf node), there is a sibling next to it (the nearest one before it, else the one
 *   after it, in the innermost node that contains the caret; not text that does not parse), and block mode's `askPaste` accepts the text
 *   there (it parses as nodes and has a place to go). Then the text goes in as a sibling after (or before) that node, with block mode's spacing. In every other case
 *   the paste is ordinary text, and stage D's filter repairs or refuses it when it would leave unbalanced brackets.
 */
import { Prec, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import type { EditorInternals } from "../editor/internals";
import { wholeNodes, type MotionHost } from "./structured-motion";
import { DEFAULT_KEYS, chordMatches } from "./keys";
import { pasteBack } from "./structured-typing";
import {
  copyNodes,
  deleteNodes,
  moveNodesBy,
  planEyeMove,
  isOpenBody,
  placeTexts,
  refusePaste,
  takeOut,
  type MoveInfo,
} from "./node-edit";
import type { BNode } from "../model/types";

export interface EditHost extends MotionHost {
  ready(): boolean;
  editor(): EditorInternals;
}

const isLeaf = (n: BNode): boolean =>
  n.slots.every((s) => s.nodes.length === 0);
const range = (h: EditHost, s: EditorState, n: BNode) => h.rangeOf(s, n);

/** the sibling nodes the selection is exactly, or null (a caret, a partial selection, several ranges) */
export function selectedNodes(h: MotionHost, s: EditorState): BNode[] | null {
  const sel = s.selection;
  if (sel.ranges.length !== 1 || sel.main.empty) return null;
  const nodes = wholeNodes(h, s, sel.main.from, sel.main.to);
  return nodes && nodes.every((n) => n.kind !== "error") ? nodes : null;
}

/** where a paste at a caret goes as a node, or null (ordinary text) */
export function caretPlace(
  h: EditHost,
  s: EditorState,
  caret: number
): { anchor: BNode; before: boolean } | null {
  // inside a token, a string or a comment (or at its end): the text belongs to it
  const prev = caret > 0 ? h.nodeAt(s, caret - 1) : null;
  if (prev && isLeaf(prev)) return null;
  // the innermost node that holds the caret strictly inside, else the top level
  let c = h.nodeAt(s, caret);
  while (c) {
    const r = range(h, s, c);
    if (r && r.from < caret && caret < r.to && !isLeaf(c)) break;
    c = h.parentOf(s, c);
    if (c && c.kind === "program") c = null;
  }
  const kids: BNode[] = [
    ...(c ? c.slots.flatMap((sl) => sl.nodes) : h.roots(s)),
  ].sort((a, b) => (range(h, s, a)?.from ?? 0) - (range(h, s, b)?.from ?? 0));
  let left: BNode | undefined;
  let right: BNode | undefined;
  for (const k of kids) {
    const r = range(h, s, k);
    // (a sign that is missing is an error with no text)
    if (!r || (k.kind === "error" && r.to === r.from)) continue;
    if (r.to <= caret) left = k;
    else if (r.from >= caret && !right) right = k;
  }
  // (text that does not parse is no block: beside it, the paste is ordinary text)
  const takes = (k?: BNode): k is BNode =>
    !!k && k.kind !== "error" && !h.attached(k);
  if (takes(left)) return { anchor: left, before: false };
  if (takes(right)) return { anchor: right, before: true };
  return null;
}

/** how the move reads structured mode's nodes (the state's tree) */
const moveInfo = (h: EditHost, s: EditorState): MoveInfo => ({
  openBody: (n) => isOpenBody(h.editor().options.table, n),
  slotOf: (n) => h.slotOf(s, n),
  attached: (n) => h.attached(n),
  wordOf: (n) => h.editor().wordOf(n),
  isWhole: (n) => h.editor().isWhole(n),
  isClear: (slot, index) => h.editor().isClear(slot, index),
  range: (n) => range(h, s, n),
  between: (a, b) => s.doc.sliceString(a, b),
  eye: {
    parentOf: (n) => h.parentOf(s, n),
    rangeOf: (n) => range(h, s, n),
    attached: (n) => h.attached(n),
    roots: () => h.roots(s),
    slice: (a, b) => s.doc.sliceString(a, b),
  },
});

/** what a move, a delete or a cut acts on: the selected nodes, else (move only) the node at the caret */
function nodesFor(
  h: EditHost,
  s: EditorState,
  caretToo: boolean
): BNode[] | null {
  const sel = selectedNodes(h, s);
  if (sel) return sel;
  if (!caretToo || !s.selection.main.empty) return null;
  const n = h.nodeAt(s, s.selection.main.head);
  return n && n.kind !== "program" && n.kind !== "error" && h.slotOf(s, n)
    ? [n]
    : null;
}

export function structuredEdit(h: EditHost): Extension {
  /** what the last copy put on the clipboard (as block mode's `clipItems`): several nodes paste as separate elements while it still holds */
  let clip = "";
  let clipItems: string[] = [];
  /** as block mode's: the parse errors of the program that `clip` was cut from, -1 when it was copied */
  let cutErrors = -1;

  const onCopy = (
    e: ClipboardEvent,
    view: EditorView,
    cut: boolean
  ): boolean => {
    if (!h.ready()) return false;
    const nodes = selectedNodes(h, view.state);
    const ed = h.editor();
    if (!nodes) {
      // (ordinary text, which CodeMirror copies or cuts; what it was is remembered, for a paste of it)
      const { ranges, main } = view.state.selection;
      if (ranges.length === 1 && !main.empty) {
        clip = view.state.sliceDoc(main.from, main.to);
        clipItems = [clip];
        cutErrors = cut ? ed.errorCount() : -1;
      }
      return false;
    }
    e.preventDefault();
    const copy = (): void => {
      clipItems = copyNodes(ed, nodes, cut);
      clip = clipItems.join("\n");
      cutErrors = cut ? ed.errorCount() : -1;
      e.clipboardData?.setData("text/plain", clip);
    };
    if (cut) takeOut(ed, nodes, true, "paste-refused", copy);
    else copy();
    return true;
  };

  /** a paste as ordinary text (true: done here). What was just cut may bring its parse errors back, as `cutErrors` lets a block do: a bracket of it is not dropped for them (seed 50086293) */
  const pasteAsText = (
    e: ClipboardEvent,
    view: EditorView,
    text: string
  ): boolean => {
    if (text !== clip || cutErrors < 0) return false;
    e.preventDefault();
    view.dispatch(view.state.replaceSelection(text), {
      annotations: pasteBack.of(cutErrors),
      userEvent: "input.paste",
      scrollIntoView: true,
    });
    return true;
  };

  const onPaste = (e: ClipboardEvent, view: EditorView): boolean => {
    if (!h.ready()) return false;
    const text = e.clipboardData?.getData("text/plain") || clip;
    if (!text.trim()) return false;
    const items = clipItems.length > 1 && text === clip ? clipItems : [text];
    const s = view.state;
    const nodes = selectedNodes(h, s);
    let plan: {
      anchor: BNode;
      before: boolean;
      over: boolean;
      through?: BNode;
    };
    if (nodes)
      plan = {
        anchor: nodes[0],
        before: false,
        over: true,
        through: nodes[nodes.length - 1],
      };
    else {
      const sel = s.selection;
      if (sel.ranges.length !== 1 || !sel.main.empty) return false;
      const at = caretPlace(h, s, sel.main.head);
      if (!at) return pasteAsText(e, view, text);
      plan = { ...at, over: false };
    }
    const ed = h.editor();
    try {
      // (text that does not parse, or has nowhere to go, is ordinary text: stage D's filter repairs or refuses it)
      const { anchor, before, over, through } = plan;
      const against = ed.askPaste(anchor, items, before, over, through);
      const back = text === clip && against.errors <= cutErrors;
      const errors = against.errors > ed.errorCount();
      if ((against.message || errors) && !back)
        return pasteAsText(e, view, text);
      if (against.words) refusePaste(ed);
      else placeTexts(ed, anchor, items, before, over, through);
    } catch {
      return pasteAsText(e, view, text);
    }
    e.preventDefault();
    return true;
  };

  const del = (view: EditorView): boolean => {
    if (!h.ready()) return false;
    const nodes = selectedNodes(h, view.state);
    if (!nodes) return false;
    try {
      deleteNodes(h.editor(), nodes, "paste-refused");
    } catch {
      return false;
    }
    return true;
  };

  const move =
    (dir: 1 | -1) =>
    (view: EditorView): boolean => {
      if (!h.ready()) return false;
      const s = view.state;
      const nodes = nodesFor(h, s, true);
      const ed = h.editor();
      if (!nodes) {
        // (a text selection that is not whole nodes, or a caret in no node: say so)
        ed.sound("beep", "select-refused");
        ed.say("Select a node first: Alt-= selects the node at the caret");
        return true;
      }
      const plan = planEyeMove(moveInfo(h, s), nodes, dir);
      if (typeof plan === "string") {
        ed.sound("beep", "drop-refused");
        ed.say(plan);
        return true;
      }
      let moved: { shift: number | null } | null;
      try {
        moved = moveNodesBy(ed, moveInfo(h, s), nodes, dir);
      } catch {
        ed.sound("beep", "drop-refused");
        ed.say("Cannot move there");
        return true;
      }
      // (a move that moveNodesBy refused, and said why: nothing moved)
      if (!moved) return true;
      ed.say(dir < 0 ? "Moved up" : "Moved down");
      const swapped = moved.shift;
      if (typeof swapped === "number") {
        // (a swap across slots: the same nodes, `shift` further on, stay selected)
        const rs = nodes.map(
          (n) => range(h, s, n) as { from: number; to: number }
        );
        view.dispatch({
          selection: {
            anchor: Math.min(...rs.map((r) => r.from)) + swapped,
            head: Math.max(...rs.map((r) => r.to)) + swapped,
          },
          scrollIntoView: true,
        });
        return true;
      }
      // the whole group stays selected, so that the key can be pressed again (moveNodes selects the last one moved)
      const t = view.state;
      const last = view.state.selection.main;
      let n: BNode | null = h.nodeAt(t, last.from);
      while (n) {
        const r = range(h, t, n);
        if (r && r.from === last.from && r.to === last.to) break;
        n = h.parentOf(t, n);
      }
      const sl = n && h.slotOf(t, n);
      if (n && sl) {
        let i = sl.nodes.indexOf(n);
        for (let k = nodes.length - 1; k > 0 && i > 0;) {
          i--;
          if (!h.attached(sl.nodes[i])) k--;
        }
        const r0 = range(h, t, sl.nodes[i]);
        if (r0)
          view.dispatch({
            selection: { anchor: r0.from, head: last.to },
            scrollIntoView: true,
          });
      }
      return true;
    };

  return [
    EditorView.domEventHandlers({
      // (the move chords by `code` as well as `key`, as the motion keys: a Mac's Option changes `key`)
      keydown: (e, view) => {
        const mac =
          typeof navigator !== "undefined" &&
          /Mac|iPhone|iPad/.test(navigator.platform || "");
        for (const k of DEFAULT_KEYS) {
          if (k.command !== "moveUp" && k.command !== "moveDown") continue;
          if (!chordMatches(mac ? k.mac : k.other, e)) continue;
          e.preventDefault();
          move(k.command === "moveDown" ? 1 : -1)(view);
          return true;
        }
        return false;
      },
      copy: (e, view) => onCopy(e, view, false),
      cut: (e, view) => onCopy(e, view, true),
      paste: onPaste,
    }),
    Prec.high(
      keymap.of([
        { key: "Backspace", run: del },
        { key: "Delete", run: del },
      ])
    ),
  ];
}
