/** @jest-environment jsdom */
// @ts-nocheck
// PORTED from packages/codemirror-blocks/spec/interaction-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.
import wescheme from "../compat/wescheme";

import {
  cmd_ctrl,
  click,
  doubleClick,
  elementForNode,
  isNodeEditable,
  keyDown,
  mountCMB,
  mouseDown,
  teardown,
} from "../compat/test-utils";
import { API } from "../compat/test-utils";
import { ASTNode } from "../compat/test-utils";

import { typeChar } from "../compat/gestures";
import { setEditableText } from "../compat/editing";

let cmb: API;

beforeEach(() => {
  ({ cmb } = mountCMB(wescheme));
});
afterEach(teardown);

const root = (i = 0) => cmb.getAst().rootNodes[i];
const kids = (node: ASTNode) => [...node.children()];
const expanded = (node: ASTNode) =>
  elementForNode(node)?.getAttribute("aria-expanded");

describe("clicking", () => {
  beforeEach(() => {
    cmb.setValue("(f x y)\n42");
  });

  it("a literal starts editing it", () => {
    click(root(1));
    expect(isNodeEditable(root(1))).toBe(true);
  });

  it("an expression does not", () => {
    click(root(0));
    expect(isNodeEditable(root(0))).toBe(false);
  });

  it("empty editor space leaves the editor usable", () => {
    click(cmb.getWrapperElement());
    mouseDown(root(0));
    expect(cmb.getFocusedNode()?.id).toBe(root(0).id);
  });

  it("another block while editing saves the edit and focuses that block", () => {
    mouseDown(root(1));
    keyDown("Enter");
    setEditableText("7");
    mouseDown(root(0));
    expect(cmb.getValue()).toBe("(f x y)\n7");
    expect(cmb.getFocusedNode()?.toString()).toBe("(f x y)");
  });
});

describe("double-clicking", () => {
  beforeEach(() => {
    cmb.setValue("(f x y)");
  });

  it("collapses an expression, then expands it again", () => {
    expect(expanded(root())).toBe("true");
    doubleClick(root());
    expect(expanded(root())).toBe("false");
    doubleClick(root());
    expect(expanded(root())).toBe("true");
  });

  it("never changes the document", () => {
    doubleClick(root());
    doubleClick(root());
    expect(cmb.getValue()).toBe("(f x y)");
  });
});

describe("collapsing", () => {
  it("is remembered while other nodes are edited", () => {
    cmb.setValue("(f x)\n(g y)");
    doubleClick(root(0));
    expect(expanded(root(0))).toBe("false");
    const y = kids(root(1))[1];
    mouseDown(y);
    keyDown("Enter");
    setEditableText("zzz");
    keyDown("Enter");
    expect(cmb.getValue()).toBe("(f x)\n(g zzz)");
    expect(expanded(cmb.getAst().rootNodes[0])).toBe("false");
  });

  it("applies to every root with Shift-Left, and is undone with Shift-Right", () => {
    cmb.setValue("(f x)\n(g y)");
    mouseDown(root(0));
    keyDown("ArrowLeft", { shiftKey: true }, root(0));
    expect(expanded(root(0))).toBe("false");
    expect(expanded(root(1))).toBe("false");
    keyDown("ArrowRight", { shiftKey: true });
    expect(expanded(root(0))).toBe("true");
    expect(expanded(root(1))).toBe("true");
  });

  it("doesn't stop a collapsed block being deleted, and undo brings it back", () => {
    cmb.setValue("(f x)\n(g y)");
    cmb.clearHistory();
    mouseDown(root(0));
    keyDown("ArrowLeft", {}, root(0));
    keyDown(" ", {}, root(0));
    keyDown("Delete", {}, root(0));
    expect(cmb.getAst().rootNodes).toHaveLength(1);
    keyDown("Z", cmd_ctrl);
    expect(cmb.getAst().rootNodes).toHaveLength(2);
  });
});

describe("selection", () => {
  beforeEach(() => {
    cmb.setValue("(f x y)\n42");
  });
  const select = (node: ASTNode) => {
    mouseDown(node);
    keyDown(" ", {}, node);
  };

  it("is kept for nodes an edit leaves alone", () => {
    select(root(0));
    const before = cmb.getSelectedNodes().map((n) => n.toString());
    expect(before).toContain("(f x y)");
    cmb.replaceRange(" 99", { line: 1, ch: 2 });
    expect(cmb.getSelectedNodes().map((n) => n.toString())).toContain(
      "(f x y)"
    );
  });

  it("is cleared when editing begins", () => {
    select(root(1));
    keyDown("Enter");
    expect(cmb.getSelectedNodes()).toEqual([]);
  });

  it("is empty after undoing an edit that removed the selected node", () => {
    cmb.clearHistory();
    select(root(1));
    keyDown("Delete", {}, root(1));
    keyDown("Z", cmd_ctrl);
    expect(cmb.getSelectedNodes()).toEqual([]);
  });
});

describe("when the last block is deleted", () => {
  it("keyboard focus moves into the editor instead of falling to the page", () => {
    cmb.setValue("42");
    mouseDown(root());
    keyDown(" ", {}, root());
    keyDown("Delete", {}, root());
    expect(cmb.getAst().rootNodes).toEqual([]);
    expect(document.activeElement).not.toBe(document.body);
    expect(cmb.getWrapperElement().contains(document.activeElement)).toBe(true);
  });

  it("typing then works straight away", () => {
    cmb.setValue("42");
    mouseDown(root());
    keyDown(" ", {}, root());
    keyDown("Delete", {}, root());
    typeChar(cmb, "7"); // (the old test fired a keypress on the CM5 input)
    keyDown("Enter");
    expect(cmb.getValue()).toBe("7");
  });
});
