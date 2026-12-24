/** @jest-environment jsdom */
/*
 * Ctrl-Shift-Z redoes wherever the focus is. With Caps Lock on, Shift makes the letter small, and CodeMirror, which has the key when no block
 * has the focus, read `z` with Ctrl as Ctrl-Z: it undid once more.
 */
import { undoDepth } from "@codemirror/commands";
import { key, make, text } from "./helpers";

/** an editor in `mode` whose last change of two is undone, and what has the keys while no block has the focus */
function undone(mode: "blocks" | "structured" | "text") {
  const ed = make("javascript", "f(1);\n");
  for (const t of ["f(2);\n", "f(3);\n"]) {
    ed.view.dispatch({
      changes: { from: 0, to: ed.view.state.doc.length, insert: t },
      userEvent: "input.paste",
    });
    ed.view.dispatch({ selection: { anchor: 0 } });
  }
  expect(ed.setMode(mode)).toBeNull();
  const el = ed.view.contentDOM;
  el.focus();
  key(el, "z", { ctrlKey: true, keyCode: 90 });
  return { ed, el };
}

describe.each(["blocks", "structured", "text"] as const)("%s mode", (mode) => {
  test.each(["Z", "z"])("Ctrl-Shift-Z that says %s redoes", (letter) => {
    const { ed, el } = undone(mode);
    const before = text(ed);
    const depth = undoDepth(ed.view.state);
    expect(before).not.toBe("f(3);\n");
    const press = () =>
      key(el, letter, { ctrlKey: true, shiftKey: true, keyCode: 90 });
    expect(press()).toBe(false); // (the browser does not redo as well)
    expect(text(ed)).toBe("f(3);\n");
    expect(undoDepth(ed.view.state)).toBe(depth + 1);
    // (with nothing left to redo it does nothing: it does not undo)
    press();
    expect(text(ed)).toBe("f(3);\n");
  });
  test("Ctrl-Z still undoes, Caps Lock or not", () => {
    const { ed, el } = undone(mode);
    key(el, "Z", { ctrlKey: true, keyCode: 90 });
    expect(text(ed)).toBe("f(1);\n");
  });
});
