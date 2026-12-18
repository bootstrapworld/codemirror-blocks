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

test("other modes select no block, and a selection with another event is a page's own", () => {
  const { ed, picked, select } = setup();
  ed.setMode("structured");
  select("1");
  select("1", "select.pointer");
  ed.setMode("blocks");
  expect(picked()).toEqual([]);
  select("1", "undo");
  expect(picked()).toEqual([]);
});

test("a selection the user makes selects every block it includes", () => {
  const { picked, select } = setup();
  select("(f 1 2 3)\n(g)", "select.pointer");
  expect(picked()).toEqual(["(f 1 2 3)", "(g)"]);
  // (the first root is cut into: only what lies wholly inside the range)
  select("2 3)\n(g)", "select.pointer");
  expect(picked()).toEqual(["2", "3", "(g)"]);
  select("1", "select");
  expect(picked()).toEqual(["1"]);
});

test("a user's selection that takes in no block drops what the one before took in, and no more", () => {
  const { ed, picked, select } = setup();
  ed.view.dispatch({ selection: { anchor: 0 } });
  const g = ed.roots()[1];
  ed.toggleSelect(g); // (Space)
  ed.view.dispatch({
    selection: { anchor: 0, head: 1 },
    userEvent: "select.pointer",
  });
  expect(picked()).toEqual(["(g)"]); // (cuts into the first root: nothing taken in, nothing to drop)
  select("(f 1 2 3)", "select.pointer");
  expect(picked()).toEqual(["(f 1 2 3)"]);
  ed.view.dispatch({ selection: { anchor: 2 }, userEvent: "select.pointer" });
  expect(picked()).toEqual([]);
});
