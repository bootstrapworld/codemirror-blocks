/** @jest-environment jsdom */
// @ts-nocheck
// PORTED from packages/codemirror-blocks/spec/api-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.
// REPLACEMENT: class N: the behaviours (selection and focus read, text change from code, undo/redo from code) are tested by spec/cm6-api.test.ts; cursor, bookmarks and the passthroughs have no counterpart
import wescheme from "../compat/wescheme";

/*eslint no-unused-vars: "off"*/
import {
  teardown,
  click,
  mouseDown,
  keyDown,
  mountCMB,
} from "../compat/test-utils";
import { API } from "../compat/test-utils";
import CodeMirror from "../compat/codemirror";
import { debugLog } from "../compat/utils";

debugLog("Doing api-test.js");

function simpleCursor(cur: CodeMirror.Position) {
  const { line, ch } = cur;
  return { line, ch };
}

describe("when testing CM apis,", () => {
  let cmb!: API;

  const roots = () => cmb.getAst().rootNodes;
  const currentFirstRoot = () => roots()[0];
  const currentThirdRoot = () => roots()[2];

  beforeEach(async () => {
    cmb = mountCMB(wescheme).cmb;
    cmb.setBlockMode(false);
    cmb.setValue(`(+ 1 2)\ny`);
  });

  afterEach(teardown);

  it("those unsupported in the BlockEditor should throw errors", async () => {
    cmb.setBlockMode(true);
    expect(() => cmb.cursorCoords(true, "page")).toThrow();
    expect(() => cmb.addKeyMap("foo")).toThrow();
    expect(() => cmb.addOverlay(true)).toThrow();
    expect(() => cmb.charCoords({ line: 0, ch: 0 })).toThrow();
    expect(() => cmb.coordsChar({ left: 0, top: 0 })).toThrow();
    expect(() => cmb.endOperation()).toThrow();
    expect(() => cmb.findPosH({ line: 0, ch: 0 }, 0, "", true)).toThrow();
    expect(() => cmb.findPosV({ line: 0, ch: 0 }, 0, "")).toThrow();
    expect(() => cmb.getExtending()).toThrow();
    expect(() => cmb.indentLine(0)).toThrow();
    //expect(()=>cmb.off(true)).toThrow();
    //expect(()=>cmb.on(true)).toThrow();
    expect(() => cmb.redoSelection()).toThrow();
    expect(() => cmb.removeKeyMap("foo")).toThrow();
    expect(() => cmb.removeOverlay(true)).toThrow();
    expect(() => cmb.setExtending(true)).toThrow();
    expect(() => cmb.startOperation()).toThrow();
    expect(() => cmb.toggleOverwrite(true)).toThrow();
    expect(() => cmb.undoSelection()).toThrow();
  });

  it("those unsupported in the TextEditor should throw errors", async () => {
    expect(() => cmb.startOperation()).toThrow();
    expect(() => cmb.endOperation()).toThrow();
    expect(() => cmb.operation(() => {})).toThrow();
    //expect(()=>cmb.on()).toThrow();
    //expect(()=>cmb.off()).toThrow();
  });

  it("addSelection should work as-is for text mode", async () => {
    expect(cmb.listSelections().length).toBe(1);
    cmb.addSelection({ line: 0, ch: 0 }, { line: 0, ch: 7 });
    // strip out the first selection, build a simple from/to Object
    const r = cmb.listSelections()[0];
    const simpleRange = { from: r.anchor, to: r.head };
    expect(simpleRange).toEqual({
      from: { line: 0, ch: 0 },
      to: { line: 0, ch: 7 },
    });
  });

  it("addSelection should work as-expected for block mode", async () => {
    cmb.setBlockMode(true);
    expect(cmb.listSelections().length).toBe(1);
    cmb.addSelection({ line: 0, ch: 0 }, { line: 0, ch: 7 });
    // the block is the selection: the cursor that was there is not one too
    expect(cmb.listSelections().length).toBe(1);
    const firstRoot = currentFirstRoot().element;
    expect(firstRoot!.getAttribute("aria-selected")).toBe("true");
  });

  it("getCursor should only work with head/to for Blocks", async () => {
    cmb.setBlockMode(true);
    mouseDown(currentFirstRoot());
    expect(simpleCursor(cmb.getCursor())).toEqual({ line: 0, ch: 0 });
    expect(() => cmb.getCursor("head")).toThrow();
    expect(() => cmb.getCursor("anchor")).toThrow();
    expect(cmb.getCursor("from")).toEqual({ line: 0, ch: 0 });
    expect(cmb.getCursor("to")).toEqual({ line: 0, ch: 7 });
  });

  it("getSelection should work as-is for text", async () => {
    cmb.setValue(`(+ 1 2)\ny`);
    cmb.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 1 });
    expect(cmb.getSelection("MOO")).toBe("(+ 1 2)MOOy");
  });

  it("getSelection should work as-expected for blocks selected programmatically", async () => {
    cmb.setValue(`(+ 1 2)\ny`);
    cmb.setBlockMode(true);
    // blockmode API test
    cmb.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 1 });
    expect(cmb.getSelection("MOO")).toBe("(+ 1 2)MOOy");
    cmb.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 });
    expect(cmb.getSelection("MOO")).toBe("");
  });

  it("getSelection should work as-expected for blocks", async () => {
    cmb.setBlockMode(true);
    // blockmode API test
    click(currentFirstRoot());
    keyDown(" ", {}, currentFirstRoot());
    const selectedNodes = cmb.getSelectedNodes();
    expect(selectedNodes.length).toBe(4);
    expect(cmb.getSelection("MOO")).toBe("(+ 1 2)");
    expect(currentFirstRoot().element!.getAttribute("aria-selected")).toBe(
      "true"
    );
  });

  it("getSelections should work as-is for text", async () => {
    cmb.setValue(`x\ny`);
    cmb.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 1 });
    // textmode API test
    expect(cmb.getSelections("MOO")).toEqual(["xMOOy"]);
  });

  it("getSelections should work as-expected for blocks selected programmatically", async () => {
    cmb.setBlockMode(true);
    cmb.setSelection({ line: 0, ch: 0 }, { line: 1, ch: 1 });
    expect(cmb.getSelections("MOO")).toEqual(["(+ 1 2)MOOy"]);
    cmb.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 });
    expect(cmb.listSelections().length).toBe(1);
  });

  it("getSelections should work as-expected for blocks using block selection", async () => {
    cmb.setBlockMode(true);
    mouseDown(currentFirstRoot());
    keyDown(" ", {}, currentFirstRoot());
    const selectedNodes = cmb.getSelectedNodes();
    expect(selectedNodes.length).toBe(4);
    const selections = cmb.getSelections("MOO");
    expect(selections).toEqual(["(+ 1 2)"]);
    expect(currentFirstRoot().element!.getAttribute("aria-selected")).toBe(
      "true"
    );
  });

  it("hasFocus", async () => {
    // textmode API test
    cmb.focus();
    cmb.setCursor({ line: 0, ch: 0 });
    expect(cmb.hasFocus()).toBe(true);
    cmb.setBlockMode(true);
    // blockmode API test
    cmb.focus();
    click(currentFirstRoot());
    expect(cmb.hasFocus()).toBe(true);
  });

  it("listSelections", async () => {
    cmb.setValue(`(+ 1 2)\n\n(- 3 4)`);
    // textmode API test
    cmb.setSelections([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    const selections = cmb.listSelections().map((s) => {
      return { anchor: simpleCursor(s.anchor), head: simpleCursor(s.head) };
    });
    expect(selections).toEqual([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    cmb.setBlockMode(true);
    // blockmode API test
    cmb.setSelections([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    expect(
      cmb.listSelections().map((s) => ({ anchor: s.anchor, head: s.head }))
    ).toEqual([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
  });

  it("replaceSelections should work as-expected in blockmode", async () => {
    cmb.setValue("(+ 1 2)\nx\n(+ 3 4)");
    cmb.setBlockMode(true);
    // blockmode API test
    keyDown(" ", {}, currentFirstRoot());
    expect(cmb.getSelectedNodes().length).toBe(4);
    mouseDown(currentThirdRoot());
    keyDown(" ", {}, currentThirdRoot());
    expect(cmb.getSelectedNodes().length).toBe(8);
    cmb.replaceSelections(["Maya", "Schanzer"]);
    expect(cmb.getValue()).toBe("Maya\nx\nSchanzer");
  });

  it("replaceSelections should work as-is in textmode", async () => {
    cmb.setBlockMode(false);
    cmb.setValue("(+ 1 2)\nx\n(+ 3 4)");
    // textmode API test
    cmb.setSelections([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    cmb.replaceSelections(["Maya", "Schanzer"]);
    expect(cmb.getValue()).toBe("Maya\nx\nSchanzer");
  });

  it("setSelection", async () => {
    cmb.setValue(`(+ 1 2)\n\n(- 3 4)`);
    // textmode API test
    cmb.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 7 });
    const selections = cmb.listSelections().map((s) => {
      return { anchor: simpleCursor(s.anchor), head: simpleCursor(s.head) };
    });
    expect(selections).toEqual([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
    ]);
    cmb.setBlockMode(true);
    // blockmode API test
    expect(() =>
      cmb.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 3 })
    ).toThrow();
    cmb.setSelection({ line: 0, ch: 0 });
    expect(cmb.listSelections().length).toBe(1);
    expect(
      cmb.listSelections().map((r) => ({
        anchor: simpleCursor(r.anchor),
        head: simpleCursor(r.head),
      }))
    ).toEqual([
      {
        anchor: { line: 0, ch: 0 },
        head: { line: 0, ch: 0 },
      },
    ]);
  });

  it("setSelections", async () => {
    cmb.setValue(`(+ 1 2)\n\n(- 3 4)`);
    // textmode API test
    cmb.setSelections([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    const selections = cmb.listSelections().map((s) => {
      return { anchor: simpleCursor(s.anchor), head: simpleCursor(s.head) };
    });
    expect(selections).toEqual([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    cmb.setBlockMode(true);
    // blockmode API test
    expect(() =>
      cmb.setSelections([
        { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 3 } },
        { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
      ])
    ).toThrow();
    cmb.setSelections([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
    expect(
      cmb.listSelections().map((s) => ({ anchor: s.anchor, head: s.head }))
    ).toEqual([
      { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
      { anchor: { line: 2, ch: 0 }, head: { line: 2, ch: 7 } },
    ]);
  });
});
