/** @jest-environment jsdom */
// The editor writes the heights of lines CodeMirror does not measure into its height map through a private call
// (`viewState.heightMap.updateHeight` with `measuredHeights`; see `feedUnmeasured` in lezer-view.ts). A private shape can change in any
// release: 6.44 added `hasGap` to it, the call threw, and the editor's catch hid that until the height study looked. This runs the call
// against the CodeMirror installed: a change of the shape fails here, not quietly in a page.
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { measuredHeights } from "../src/lezer-view";

class Root extends WidgetType {
  toDOM() {
    return document.createElement("span");
  }
}

test("CodeMirror's private height map takes the heights the editor gives it", () => {
  // (each root is a replace decoration over its text, as in the editor: CodeMirror keeps such a line as a text node of its map, whose
  // update asks the measured heights more than a plain-text gap does)
  const view = new EditorView({
    state: EditorState.create({
      doc: "a\nb\n(c\n 1)\nd",
      extensions: EditorView.decorations.of(
        Decoration.set(Decoration.replace({ widget: new Root() }).range(4, 10))
      ),
    }),
    parent: document.body,
  });
  // (a root of two lines, as most are: a widget that spans a line break is what CodeMirror keeps in its map)
  expect(String((view as any).viewState.heightMap)).toMatch(/line/);
  const vs = (view as any).viewState;
  expect(typeof vs.heightMap.updateHeight).toBe("function");
  const from = view.state.doc.line(3).from;
  vs.heightMap = vs.heightMap.updateHeight(
    vs.heightOracle,
    0,
    false,
    measuredHeights(from, [123])
  );
  // (the map itself: `lineBlockAt` answers from the lines of the viewport, measured before, and in jsdom all of this text is viewport)
  const ByPos = 0; // (QueryType.ByPos)
  expect(vs.heightMap.lineAt(from, ByPos, vs.heightOracle, 0, 0).height).toBe(
    123
  );
  view.destroy();
});
