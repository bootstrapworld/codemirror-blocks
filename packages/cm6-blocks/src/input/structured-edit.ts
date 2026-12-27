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
 *   after it, in the innermost node that contains the caret), and block mode's `refusePaste` accepts the text there (it parses as nodes
 *   and has a place to go). Then the text goes in as a sibling after (or before) that node, with block mode's spacing. In every other case
 *   the paste is ordinary text, and stage D's filter repairs or refuses it when it would leave unbalanced brackets.
 */
import { Prec, type EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { refuseWhenDamaged, runGuarded } from "./edit-guard";
import type { EditorInternals } from "../editor/internals";
import { wholeNodes, type MotionHost } from "./structured-motion";
import { DEFAULT_KEYS, chordMatches } from "./keys";
import {
  copyNodes,
  deleteNodes,
  moveNodesBy,
  planEyeMove,
  isOpenBody,
  placeTexts,
  takeOut,
  type MoveInfo,
} from "./node-edit";
import type { BNode } from "../model/types";

export interface EditHost extends MotionHost {
  ready(): boolean;
  editor(): EditorInternals;
  /** how many parse errors the state has (O(1)) */
  errorCount(state: EditorState): number;
}

const isLeaf = (n: BNode): boolean =>
  n.slots.every((s) => s.nodes.length === 0);
const range = (h: EditHost, s: EditorState, n: BNode) => h.rangeOf(s, n);

/** the sibling nodes the selection is exactly, or null (a caret, a partial selection, several ranges) */
export function selectedNodes(h: EditHost, s: EditorState): BNode[] | null {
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
  const kids: BNode[] = (c ? c.slots.flatMap((sl) => sl.nodes) : h.roots(s))
    .filter((k) => k.kind !== "error")
    .sort((a, b) => (range(h, s, a)?.from ?? 0) - (range(h, s, b)?.from ?? 0));
  let left: BNode | undefined;
  let right: BNode | undefined;
  for (const k of kids) {
    const r = range(h, s, k);
    if (!r) continue;
    if (r.to <= caret) left = k;
    else if (r.from >= caret && !right) right = k;
  }
  if (left && !h.attached(left)) return { anchor: left, before: false };
  if (right && !h.attached(right)) return { anchor: right, before: true };
  return null;
}

/** how the move reads structured mode's nodes (the state's tree) */
const moveInfo = (h: EditHost, s: EditorState): MoveInfo => ({
  openBody: (n) => isOpenBody(h.editor().options.table, n),
  slotOf: (n) => h.slotOf(s, n),
  attached: (n) => h.attached(n),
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

  /**
   * Run a paste or a move; one that leaves more parse errors than it found (moving an operand past its operator) is refused before it reaches
   * the document (no undo step, nothing to redo). Returns whether it stayed. (A delete is asked about before it is made: `takeOut`.)
   */
  const guarded = (view: EditorView, edit: () => void): boolean =>
    runGuarded(view, (st) => h.errorCount(st), edit);
  const refused = (): void => {
    const ed = h.editor();
    ed.sound("beep", "paste-refused");
    ed.say("That would leave text that does not parse");
  };

  const onCopy = (
    e: ClipboardEvent,
    view: EditorView,
    cut: boolean
  ): boolean => {
    if (!h.ready()) return false;
    const nodes = selectedNodes(h, view.state);
    if (!nodes) return false;
    const ed = h.editor();
    if (cut && refuseWhenDamaged(view.state, ed, "paste-refused")) {
      e.preventDefault();
      return true;
    }
    e.preventDefault();
    const copy = (): void => {
      clipItems = copyNodes(ed, nodes, cut);
      clip = clipItems.join("\n");
      e.clipboardData?.setData("text/plain", clip);
    };
    if (cut) takeOut(ed, nodes, true, "paste-refused", copy);
    else copy();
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
      if (!at) return false;
      plan = { ...at, over: false };
    }
    const ed = h.editor();
    if (ed.errorCount(s) > 0) return false; // (a damaged tree: the plain-text paste, with stage D's filter)
    try {
      // (text that does not parse, or has nowhere to go, is ordinary text: stage D's filter repairs or refuses it)
      if (
        ed.refusePaste(plan.anchor, items, plan.before, plan.over, plan.through)
      )
        return false;
      const p = plan;
      if (
        !guarded(view, () =>
          placeTexts(ed, p.anchor, items, p.before, p.over, p.through)
        )
      )
        return false;
    } catch {
      return false;
    }
    e.preventDefault();
    return true;
  };

  const del = (view: EditorView): boolean => {
    if (!h.ready()) return false;
    const nodes = selectedNodes(h, view.state);
    if (!nodes) return false;
    if (refuseWhenDamaged(view.state, h.editor(), "paste-refused")) return true;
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
      if (refuseWhenDamaged(s, ed, "drop-refused")) return true;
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
      let moved: { shift: number | null } | null = null;
      try {
        if (
          !guarded(view, () => {
            moved = moveNodesBy(ed, moveInfo(h, s), nodes, dir);
          })
        ) {
          refused();
          return true;
        }
      } catch {
        ed.sound("beep", "drop-refused");
        ed.say("Cannot move there");
        return true;
      }
      // (a move that moveNodesBy refused, and said why: nothing moved)
      if (!moved) return true;
      ed.say(dir < 0 ? "Moved up" : "Moved down");
      const swapped = (moved as { shift: number | null } | null)?.shift;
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
