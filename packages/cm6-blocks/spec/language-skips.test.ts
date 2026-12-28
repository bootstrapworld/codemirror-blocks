/** @jest-environment jsdom */
/*
 * A filter that reads tr.state and refuses the transaction must not leave the parse of the refused document in the state it started from
 * (src/editor/language-skips.ts; soak seeds 476702, 476629, 475542: Pyret, cut and paste in structured mode).
 */
import { StreamLanguage } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { keepLanguageSkips, trialState } from "../src/editor/language-skips";

const lang = StreamLanguage.define({
  token: (s) => {
    s.skipToEnd();
    return null;
  },
});
const DOC = Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n");

function run(guard: boolean): void {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const refuse = EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || tr.newDoc.length <= tr.startState.doc.length)
      return tr;
    const forget = guard ? keepLanguageSkips(tr.startState) : () => {};
    void tr.state; // (what a guard reads to count the parse errors of the edit)
    forget();
    return [];
  });
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: DOC, extensions: [lang, refuse] }),
  });
  view.dispatch({ changes: { from: 100, to: 400 } });
  for (const at of [
    0,
    1000,
    view.state.doc.length - 3,
    view.state.doc.length,
  ]) {
    view.dispatch({ changes: { from: at, insert: "x\n".repeat(60) } });
    view.dispatch({ selection: { anchor: 1 } });
  }
  view.destroy();
  parent.remove();
}

describe("a refused transaction leaves the parse of its state as it was", () => {
  test("with keepLanguageSkips, later transactions are applied", () => {
    expect(() => run(true)).not.toThrow();
  });
  test("an edit that is tried and then made is applied", () => {
    const view = new EditorView({
      state: EditorState.create({ doc: DOC, extensions: [lang] }),
    });
    view.dispatch({ changes: { from: 100, to: 400 } });
    const { doc } = view.state;
    for (const insert of ["()", "x\n".repeat(60)]) {
      const changes = { from: 1000, insert };
      const tried = trialState(view.state, { changes });
      view.dispatch({ changes });
      expect(tried.doc.eq(view.state.doc)).toBe(true);
    }
    expect(view.state.doc.length).toBe(doc.length + 122);
    view.destroy();
  });
  test("a state with no language is fine", () => {
    const st = EditorState.create({ doc: "a" });
    expect(() => keepLanguageSkips(st)()).not.toThrow();
  });
});
