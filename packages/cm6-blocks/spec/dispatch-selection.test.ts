/** @jest-environment jsdom */
/*
 * Block mode: a page's `dispatch({ selection })` that is exactly whole blocks selects them.
 */
import { EditorSelection } from "@codemirror/state";
import { make } from "./helpers";

const DOC = "(f 1 2 3)\n(g)\n";
const setup = () => {
  const ed = make("scheme", DOC);
  const picked = (): string[] =>
    ed.selectedBlocks().map((n) => ed.view.state.sliceDoc(n.from, n.to));
  const select = (text: string, userEvent?: string): void => {
    const from = DOC.indexOf(text);
    ed.view.dispatch({
      selection: { anchor: from, head: from + text.length },
      userEvent,
    });
  };
  return { ed, picked, select };
};

test("one block, backwards too; a run of siblings; several ranges", () => {
  const { ed, picked, select } = setup();
  select("(f 1 2 3)");
  expect(picked()).toEqual(["(f 1 2 3)"]);
  ed.view.dispatch({ selection: { anchor: 4, head: 3 } });
  expect(picked()).toEqual(["1"]);
  select("1 2");
  expect(picked()).toEqual(["1", "2"]);
  select("(f 1 2 3)\n(g)");
  expect(picked()).toEqual(["(f 1 2 3)", "(g)"]);
  ed.view.dispatch({
    selection: EditorSelection.create([
      EditorSelection.range(3, 4),
      EditorSelection.range(7, 8),
    ]),
  });
  // (every range counts, though CodeMirror itself keeps only the main one unless the page allows several)
  expect(picked()).toEqual(["1", "3"]);
});

test("any other selection leaves the selected blocks as they are", () => {
  const { ed, picked, select } = setup();
  select("2");
  select("1 2 3)");
  expect(picked()).toEqual(["2"]);
  ed.view.dispatch({ selection: { anchor: 0 } });
  expect(picked()).toEqual(["2"]);
  expect(ed.view.state.selection.main.head).toBe(0);
});

test("CodeMirror's own selections, and other modes, select no block", () => {
  const { ed, picked, select } = setup();
  select("1", "select.pointer");
  select("1", "select");
  expect(picked()).toEqual([]);
  ed.setMode("structured");
  select("1");
  ed.setMode("blocks");
  expect(picked()).toEqual([]);
});
