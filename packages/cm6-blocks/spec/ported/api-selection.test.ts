/** @jest-environment jsdom */
// @ts-nocheck
// PORTED from packages/codemirror-blocks/spec/api-selection-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.
// REPLACEMENT: class N: the behaviours (selected blocks read in order, one selection, focus read, replacing a selected block, refusing text that is not whole blocks) are tested by spec/cm6-api.test.ts; extendSelection, markText and runMode have no counterpart
import wescheme from "../compat/wescheme";
import { mountCMB, mouseDown, teardown } from "../compat/test-utils";
import { API } from "../compat/test-utils";
import { allowConsoleErrors } from "../compat/global-setup";

/**
 * The CodeMirror API as the block editor offers it: selections that may only
 * hold whole blocks, marks that may only go on blocks, and what is not
 * supported.
 */
const pos = (line: number, ch: number) => ({ line, ch });
const simple = (p: { line: number; ch: number }) => pos(p.line, p.ch);
const ranges = (cmb: API) =>
  cmb
    .listSelections()
    .map((r) => ({ anchor: simple(r.anchor), head: simple(r.head) }));
const selected = (cmb: API) => cmb.getSelectedNodes().map(String);

let cmb: API;
beforeEach(() => {
  cmb = mountCMB(wescheme).cmb;
  // loaded in text mode, with the cursor at the end of the document (the
  // cursor goes with the one CodeMirror into block mode), and then switched
  cmb.setBlockMode(false);
  cmb.setValue("(+ 1 2)\n\n(- 3 4)\nx");
  cmb.setCursor(pos(3, 1));
  cmb.setBlockMode(true);
});
afterEach(teardown);

describe("selecting a block", () => {
  it("makes the block the only selection, not one of two with the cursor", () => {
    // the cursor is at the end of the document; selecting a block used to
    // leave it in the list as a second, empty range
    expect(simple(cmb.getCM().getCursor())).toEqual(pos(3, 1));
    cmb.setSelection(pos(0, 0), pos(0, 7));
    expect(ranges(cmb)).toEqual([{ anchor: pos(0, 0), head: pos(0, 7) }]);
    expect(cmb.getSelections()).toEqual(["(+ 1 2)"]);
    expect(selected(cmb)).toEqual(["(+ 1 2)"]);
  });

  it("makes several blocks several selections, and nothing else", () => {
    cmb.setSelections([
      { anchor: pos(0, 0), head: pos(0, 7) },
      { anchor: pos(2, 0), head: pos(2, 7) },
    ]);
    expect(ranges(cmb)).toEqual([
      { anchor: pos(0, 0), head: pos(0, 7) },
      { anchor: pos(2, 0), head: pos(2, 7) },
    ]);
    expect(cmb.getSelections()).toEqual(["(+ 1 2)", "(- 3 4)"]);
  });

  it("replaceSelection replaces the block and inserts nothing at the cursor", () => {
    cmb.setSelection(pos(0, 0), pos(0, 7));
    cmb.replaceSelection("(* 5 6)");
    expect(cmb.getValue()).toBe("(* 5 6)\n\n(- 3 4)\nx");
  });

  it("keeps the cursor as the selection when no block is selected", () => {
    cmb.setCursor(pos(1, 0));
    expect(ranges(cmb)).toEqual([{ anchor: pos(1, 0), head: pos(1, 0) }]);
  });

  it("keeps text that is selected between blocks, next to a selected block", () => {
    // the text from the end of the first block to the start of the empty line
    cmb.setSelections([
      { anchor: pos(2, 0), head: pos(2, 7) },
      { anchor: pos(0, 7), head: pos(1, 0) },
    ]);
    expect(ranges(cmb)).toEqual([
      { anchor: pos(0, 7), head: pos(1, 0) },
      { anchor: pos(2, 0), head: pos(2, 7) },
    ]);
    expect(selected(cmb)).toEqual(["(- 3 4)"]);
  });
});

describe("what is selected", () => {
  it("somethingSelected is true once a block is selected", () => {
    expect(cmb.somethingSelected()).toBe(false);
    cmb.setSelection(pos(0, 0), pos(0, 7));
    expect(cmb.somethingSelected()).toBe(true);
  });

  it("getSelections reads the text of the selected block", () => {
    cmb.setSelection(pos(0, 0), pos(0, 7));
    expect(cmb.getSelections()[0]).toBe("(+ 1 2)");
    expect(cmb.getSelections("|")[0]).toBe("(+ 1 2)");
  });

  it("hasFocus is true while a block has the focus", () => {
    mouseDown(cmb.getAst().rootNodes[0]);
    const focused = document.activeElement;
    expect(focused?.id).toMatch(/block-node/);
    expect(cmb.hasFocus()).toBe(true);
    (focused as HTMLElement).blur();
    expect(cmb.hasFocus()).toBe(false);
  });
});

describe("replacing the selection", () => {
  const first = () => cmb.getValue().split("\n")[0];

  it("replaces the selected block, and selects the new one with 'around'", () => {
    cmb.setSelection(pos(0, 0), pos(0, 7));
    cmb.replaceSelection("(* 5 6)", "around");
    expect(first()).toBe("(* 5 6)");
    expect(selected(cmb)).toContain("(* 5 6)");
    expect(ranges(cmb)[0]).toEqual({ anchor: pos(0, 0), head: pos(0, 7) });
  });

  it("replaces the selected block with 'start' and with no mode", () => {
    cmb.setSelection(pos(0, 0), pos(0, 7));
    cmb.replaceSelection("(* 5 6)", "start");
    expect(first()).toBe("(* 5 6)");

    cmb.setSelection(pos(0, 0), pos(0, 7));
    cmb.replaceSelection("(/ 8 2)");
    expect(first()).toBe("(/ 8 2)");
  });

  it("refuses new text that is not whole blocks", () => {
    allowConsoleErrors();
    cmb.setSelection(pos(0, 0), pos(0, 7));
    expect(() => cmb.replaceSelection("(* 5", "around")).toThrow();
  });
});
