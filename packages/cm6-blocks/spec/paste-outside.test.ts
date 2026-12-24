/** @jest-environment jsdom */
// Firefox sends a paste to the page's body, not to the focused block (a block is not editable): it is the editor's all the same.
import { make } from "./helpers";
import type { EditorInternals } from "../src/editor/lezer-view";

const docText = (ed: EditorInternals) => ed.view.state.doc.toString();
/** a paste whose event is on the page's body; whether the editor took it */
const pasteOnBody = (text: string): boolean => {
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(ev, {
    clipboardData: { getData: () => text, setData: () => undefined },
  });
  document.body.dispatchEvent(ev);
  return ev.defaultPrevented;
};

describe("a paste whose event is on the page's body", () => {
  test("goes beside the focused block, once, and is one undo step", () => {
    const ed = make("scheme", "(f 1)\n(g 2)");
    ed.focusNode(ed.roots()[0]);
    expect(pasteOnBody("(h 3)")).toBe(true);
    expect(docText(ed)).toBe("(f 1)\n(h 3)\n(g 2)");
    jest.requireActual("@codemirror/commands").undo(ed.view);
    expect(docText(ed)).toBe("(f 1)\n(g 2)");
  });

  test("replaces the focused block when it is selected", () => {
    const ed = make("scheme", "(f 1)\n(g 2)");
    ed.focusNode(ed.roots()[1]);
    ed.renderer.replaceSelection([ed.roots()[1]]);
    expect(pasteOnBody("(h 3)")).toBe(true);
    expect(docText(ed)).toBe("(f 1)\n(h 3)");
  });

  test("goes only to the editor that has the focus", () => {
    const one = make("scheme", "(f 1)");
    const two = make("scheme", "(g 2)");
    two.focusNode(two.roots()[0]);
    pasteOnBody("(h 3)");
    expect(docText(one)).toBe("(f 1)");
    expect(two.roots().length).toBe(2);
  });

  test("is the browser's when the focus is outside the editor", () => {
    const ed = make("scheme", "(f 1)");
    ed.focusNode(ed.roots()[0]);
    const other = document.body.appendChild(document.createElement("button"));
    other.focus();
    expect(pasteOnBody("(h 3)")).toBe(false);
    expect(docText(ed)).toBe("(f 1)");
    other.remove();
  });

  test("is the browser's in text mode", () => {
    const ed = make("scheme", "(f 1)");
    ed.setMode("text");
    ed.view.focus();
    expect(pasteOnBody("(h 3)")).toBe(false);
    expect(docText(ed)).toBe("(f 1)");
  });

  test("is not heard by an editor that is gone", () => {
    const ed = make("scheme", "(f 1)");
    ed.focusNode(ed.roots()[0]);
    ed.destroy();
    expect(pasteOnBody("(h 3)")).toBe(false);
  });
});
