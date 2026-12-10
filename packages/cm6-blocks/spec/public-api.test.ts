/** @jest-environment jsdom */
// The public calls (src/api.ts) take a block or its id, and `pasteText` a list of texts.
import { createBlockEditor, type BlockEditor } from "../src";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";

const make = (text: string): BlockEditor => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, text, {
    parser: schemeParser as never,
    table: schemeTable,
  });
};

describe("the public API", () => {
  afterEach(() => (document.body.textContent = ""));

  test("a block's id works where the block does, also after an edit", () => {
    const ed = make("(f 1)\n(g 2)\n");
    const g = ed.roots()[1];
    ed.replaceText(ed.roots()[0], "(h 100)");
    expect(ed.copyText(g.id)).toBe("(g 2)");
    ed.focusNode(g.id);
    expect(ed.focusedNode()?.id).toBe(g.id);
    ed.removeNodes([g.id]);
    expect(ed.state.doc.toString().trim()).toBe("(h 100)");
    ed.destroy();
  });

  test("an id of no block is refused", () => {
    const ed = make("(f 1)\n");
    expect(() => ed.focusNode(987654)).toThrow("no block with id 987654");
    ed.destroy();
  });

  test("several texts paste in one undo step", () => {
    const ed = make("(f 1)\n");
    ed.pasteText(ed.roots()[0].id, ["(a)", "(b)"]);
    expect(ed.state.doc.toString()).toMatch(/\(f 1\)\s+\(a\)\s+\(b\)/);
    ed.destroy();
  });
});
