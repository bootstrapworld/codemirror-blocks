/** @jest-environment jsdom */
// `ed.setState`, as `EditorView.setState`: the editor goes on working with the new document.
import { undo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { createBlockEditor } from "../src/editor/lezer-view";
import { checkBlockEditor } from "../src/editor/check";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";

const make = (text: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, text, {
    parser: schemeParser as never,
    table: schemeTable,
  });
};
const doc = (ed: ReturnType<typeof make>) => ed.state.doc.toString();

describe("setState", () => {
  afterEach(() => (document.body.textContent = ""));

  test("a fresh state: its document is drawn as blocks, and edits and undo work", () => {
    const ed = make("(f 1)");
    ed.setState(EditorState.create({ doc: "(g 2)\n(h 3)" }));
    expect(ed.roots()).toHaveLength(2);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(ed.dom.textContent).not.toContain("f");
    ed.replaceText(ed.roots()[0], "(k)");
    expect(doc(ed)).toBe("(k)\n(h 3)");
    undo(ed.view);
    expect(doc(ed)).toBe("(g 2)\n(h 3)");
    // (there is no way back into what was before the new state)
    undo(ed.view);
    expect(doc(ed)).toBe("(g 2)\n(h 3)");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("the new state's own extensions work, also after a second setState", () => {
    const ed = make("(f 1)");
    ed.setState(
      EditorState.create({
        doc: "(g 2)",
        extensions: EditorView.contentAttributes.of({ "data-page": "yes" }),
      })
    );
    expect(ed.contentDOM.getAttribute("data-page")).toBe("yes");
    ed.setState(EditorState.create({ doc: "(h 3)" }));
    expect(ed.contentDOM.getAttribute("data-page")).toBeNull();
    expect(ed.roots()).toHaveLength(1);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("a state saved from the editor comes back, with its undo history", () => {
    const ed = make("(f 1)");
    ed.replaceText(ed.roots()[0], "(f 2)");
    const saved = ed.state;
    ed.setState(EditorState.create({ doc: "(other)" }));
    ed.setState(saved);
    expect(doc(ed)).toBe("(f 2)");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.focusNode(ed.roots()[0]);
    undo(ed.view);
    expect(doc(ed)).toBe("(f 1)");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test.each(["text", "structured"] as const)("%s mode stays", (mode) => {
    const ed = make("(f 1)");
    ed.setMode(mode);
    ed.setState(EditorState.create({ doc: "(g 2)" }));
    expect(ed.mode).toBe(mode);
    expect(ed.setMode("blocks")).toBeNull();
    expect(ed.roots()).toHaveLength(1);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });
});
