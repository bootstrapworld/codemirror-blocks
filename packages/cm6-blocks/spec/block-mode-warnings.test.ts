/** @jest-environment jsdom */
// A page that asks the editor for what differs in block mode is told so, once.
import { createBlockEditor } from "../src/editor/lezer-view";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";

const make = () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, "(f 1)", {
    parser: schemeParser as never,
    table: schemeTable,
  });
};

describe("warnings for what differs in block mode", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    document.body.textContent = "";
  });
  const said = () => warn.mock.calls.map((c) => String(c[0]));

  test("once for each member, and not for what works as ever", () => {
    const ed = make();
    void [ed.state, ed.viewport, ed.dom];
    expect(said()).toEqual([]);
    ed.posAtDOM(ed.contentDOM);
    ed.posAtDOM(ed.contentDOM);
    void ed.visibleRanges;
    void ed.visibleRanges;
    expect(said()).toHaveLength(2);
    expect(said()[0]).toContain("`posAtDOM` in block mode");
    expect(said()[1]).toContain("`visibleRanges` in block mode");
    ed.destroy();
  });

  test("not in text mode, and not on `ed.view`", () => {
    const ed = make();
    ed.view.posAtDOM(ed.contentDOM);
    ed.setMode("text");
    ed.posAtDOM(ed.contentDOM);
    ed.focus();
    expect(said().filter((s) => s.startsWith("cm6-blocks"))).toEqual([]);
    ed.destroy();
  });

  test("the editor's own work warns of nothing", () => {
    const ed = make();
    ed.focusNode(ed.roots()[0]);
    ed.replaceText(ed.roots()[0], "(g 2)");
    ed.setMode("text");
    ed.setMode("blocks");
    expect(said().filter((s) => s.startsWith("cm6-blocks"))).toEqual([]);
    ed.destroy();
  });

  test("focus() and hasFocus mean the blocks too, with no warning", () => {
    const ed = make();
    expect(ed.hasFocus).toBe(false);
    ed.focus();
    expect(ed.focusedNode()?.id).toBe(ed.roots()[0].id);
    expect(ed.hasFocus).toBe(true);
    ed.setMode("text");
    ed.focus();
    expect(document.activeElement).toBe(ed.contentDOM);
    expect(said().filter((s) => s.startsWith("cm6-blocks"))).toEqual([]);
    ed.destroy();
  });
});
