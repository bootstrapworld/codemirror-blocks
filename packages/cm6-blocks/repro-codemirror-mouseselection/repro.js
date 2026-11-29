import { EditorState, StateField } from "@codemirror/state";
import { EditorView, Decoration, WidgetType } from "@codemirror/view";

class Chip extends WidgetType {
  toDOM() {
    const el = document.createElement("span");
    el.id = "chip";
    el.textContent = "[atom]";
    el.style.cssText = "background:#fc6;padding:0 4px;border:1px solid #c80";
    return el;
  }
  // let the editor handle mouse events on the widget
  ignoreEvent() {
    return false;
  }
}

const doc =
  Array.from({ length: 8 }, (_, i) => `line ${i + 1} of the document`).join(
    "\n"
  ) + "\nend ATOMHERE";
const at = doc.indexOf("ATOMHERE");

// A replace decoration (kept mapped through changes), also exposed as atomic.
const atoms = StateField.define({
  create: () =>
    Decoration.set([
      Decoration.replace({ widget: new Chip() }).range(at, at + 8),
    ]),
  update: (value, tr) => value.map(tr.changes),
  provide: (f) => [
    EditorView.decorations.from(f),
    EditorView.atomicRanges.of((v) => v.state.field(f)),
  ],
});

const view = new EditorView({
  parent: document.getElementById("editor"),
  state: EditorState.create({ doc, extensions: [atoms] }),
});
window.view = view;

// The "external" edit (collaboration, async fix, button handler): delete the first 4 chars.
window.deleteChunk = () => view.dispatch({ changes: { from: 0, to: 4 } });
document.getElementById("del").onmousedown = (e) => e.preventDefault(); // keep it from stealing the press
document.getElementById("del").onclick = window.deleteChunk;
window.addEventListener("error", (e) => console.log("ERROR: " + e.message));
