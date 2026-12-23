/*
 * Several editors on one document, the CodeMirror way: each has a state of its own, and a change made in one is dispatched in the others. The
 * editors may be in different modes. A page needs nothing from the block editor for this but its `extensions` option.
 */
import { Annotation, Transaction, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

/** a change that came from another editor of the document (it is not passed on again) */
const passedOn = Annotation.define<boolean>();

export interface SharedDocument {
  /** goes into the `extensions` of every editor of the document */
  extension: Extension;
  /** from now on `view`, which holds the document's text, gets the others' changes, and they get its own */
  add(view: EditorView): void;
  remove(view: EditorView): void;
}

export function sharedDocument(): SharedDocument {
  const views = new Set<EditorView>();
  return {
    extension: EditorView.updateListener.of(({ view, transactions }) => {
      if (!views.has(view)) return;
      for (const tr of transactions) {
        if (!tr.docChanged || tr.annotation(passedOn)) continue;
        for (const other of views)
          if (other !== view)
            other.dispatch({
              changes: tr.changes,
              // (undo takes back what was done in this editor, not what was done in the others)
              annotations: [
                passedOn.of(true),
                Transaction.addToHistory.of(false),
              ],
            });
      }
    }),
    add: (view) => void views.add(view),
    remove: (view) => void views.delete(view),
  };
}
