/*
 * WebKit (Safari) takes a `role="tree"` for a tree only when everything in it, down to the first `treeitem`, is an item, a `group`, a `div` or
 * `span` without a role, or has the role `presentation` (its `isValidTree`; it looks for that word, `none` will not do). One other element and
 * VoiceOver hears of no tree, no items, and nothing expanded or collapsed. CodeMirror puts such elements in its lines: an `<img>` beside a widget,
 * a `<br>` in an empty line. They mean nothing to a reader, so they are given the role that says so.
 */
import { type EditorView, ViewPlugin } from "@codemirror/view";

const STRAY = ".cm-widgetBuffer:not([role]), .cm-line > br:not([role])";

function mark(view: EditorView): void {
  const content = view.contentDOM;
  const tree = content.getAttribute("role") === "tree";
  // (CodeMirror says of its content that it has several lines, which only a text box may: Firefox would call the tree a text field)
  const lines = content.hasAttribute("aria-multiline");
  const found = tree ? Array.from(content.querySelectorAll(STRAY)) : [];
  if (!found.length && lines !== tree) return;
  const write = (): void => {
    for (const el of found) el.setAttribute("role", "presentation");
    if (tree) content.removeAttribute("aria-multiline");
    else content.setAttribute("aria-multiline", "true");
  };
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
