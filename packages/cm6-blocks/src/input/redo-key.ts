/*
 * Ctrl-Shift-Z while no block has the focus (CodeMirror's keys, in every mode). With Caps Lock on, Shift makes the letter small, and CodeMirror
 * does not look at Shift beside a letter: it read `z` as Ctrl-Z, and undid. (On Windows its keys have no Ctrl-Shift-Z: only Ctrl-Y.)
 */
import { redo } from "@codemirror/commands";
import { Prec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

export const redoKey = Prec.high(
  EditorView.domEventHandlers({
    keydown(e, view) {
      if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey) return false;
      if (e.key !== "z" && e.key !== "Z") return false;
      redo(view);
      return true; // (also when there is nothing to redo)
    },
  })
);
