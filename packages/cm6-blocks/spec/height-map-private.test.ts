/** @jest-environment jsdom */
// The editor gives the height of a drawn line beside the viewport to CodeMirror's private height map (`giveHeight` in src/draw/heights.ts).
// A private shape can change in any release, and the editor's catch would hide it: this runs the call against the CodeMirror installed.
import { EditorView } from "@codemirror/view";
import { giveHeight } from "../src/draw/heights";

test("CodeMirror's private height map takes a line's height, and the lines below move by it", () => {
  const view = new EditorView({ doc: "\na\nb", parent: document.body });
  const top = () => view.lineBlockAt(1).top;
  const before = top();
  const was = view.lineBlockAt(0).height;
  giveHeight((view as any).viewState, view.state.doc, 0, was + 12);
  expect(view.lineBlockAt(0).height).toBe(was + 12);
  expect(top()).toBe(before + 12);
  expect(view.lineBlockAt(3).top).toBe(top() + view.lineBlockAt(1).height);
  view.destroy();
});
