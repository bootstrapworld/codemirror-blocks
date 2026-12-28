/*
 * WebKit (Safari) takes a `role="tree"` for a tree only when everything in it, down to the first `treeitem`, is an item, a `group`, a `div` or
 * `span` without a role, or has the role `presentation` (its `isValidTree`; it looks for that word, `none` will not do). One other element and
 * VoiceOver hears of no tree, no items, and nothing expanded or collapsed. CodeMirror puts such elements in its lines: an `<img>` beside a widget,
 * a `<br>` in an empty line. They mean nothing to a reader, so they are given the role that says so.
 */
import { type EditorView, ViewPlugin } from "@codemirror/view";

const STRAY = ".cm-widgetBuffer:not([role]), .cm-line > br:not([role])";

function mark(view: EditorView): void {
  if (view.contentDOM.getAttribute("role") !== "tree") return;
  const found = view.contentDOM.querySelectorAll(STRAY);
  if (!found.length) return;
  const write = (): void =>
    found.forEach((el) => el.setAttribute("role", "presentation"));
  // (CodeMirror's observer would take a new attribute for something typed, and read the line again)
  const { observer } = view as unknown as {
    observer?: { ignore?: (f: () => void) => void };
  };
  if (observer?.ignore) observer.ignore(write);
  else write();
}

/** `start` is for the first page, which CodeMirror draws without telling its plugins */
export const treeRole = {
  extension: ViewPlugin.define(() => ({ docViewUpdate: mark })),
  start: mark,
};
