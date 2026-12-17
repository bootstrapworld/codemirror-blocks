/**
 * Guarded edits: an edit that leaves more parse errors than it found is refused. The refusal is made BEFORE the document changes, by a
 * transaction filter, so that nothing reaches the undo history: taking the edit back with `undo` left it on the REDO stack, and the next
 * redo brought the refused edit back (soak seed 10400738, "redo-all after move").
 */
import { EditorState, type Extension } from "@codemirror/state";
import { undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { keepLanguageSkips } from "../editor/language-skips";

type Active = {
  before: number;
  errors: (s: EditorState) => number;
  rejected: boolean;
};
let active: Active | null = null;

/** the filter that refuses a document change with more errors than `before` while a guarded edit runs */
export function editGuardFilter(errors: (s: EditorState) => number): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (!active || !tr.docChanged) return tr;
    const forget = keepLanguageSkips(tr.startState);
    if (errors(tr.state) <= active.before) return tr;
    forget();
    active.rejected = true;
    return [];
  });
}

/**
 * Run `edit`; true when it stayed (or changed nothing). One that leaves more parse errors is refused whole (the filter, no history
 * event); should an edit make several transactions of which only some were refused, the rest is taken back with `undo`.
 */
export function runGuarded(
  view: EditorView,
  errors: (s: EditorState) => number,
  edit: () => void
): boolean {
  const before = errors(view.state);
  const doc = view.state.doc;
  const outer = active;
  const mine: Active = { before, errors, rejected: false };
  active = mine;
  try {
    edit();
  } finally {
    active = outer;
  }
  if (view.state.doc === doc) return !mine.rejected;
  if (errors(view.state) <= before) return true;
  undo(view);
  return false;
}

/** a parse error is damage that invalidates the tree: a tree-based edit (move, delete, cut, node paste, drop) is refused while any remains */
export const FIX_ERRORS = "Fix the parse errors first";

/** true (after a beep and the announcement) when the document has a parse error, so that a tree-based edit must not run */
export function refuseWhenDamaged(
  state: EditorState,
  ed: {
    errorCount(s: EditorState): number;
    sound(kind: "beep", event: never): void;
    say(m: string): void;
  },
  event: string
): boolean {
  if (ed.errorCount(state) === 0) return false;
  ed.sound("beep", event as never);
  ed.say(FIX_ERRORS);
  return true;
}
