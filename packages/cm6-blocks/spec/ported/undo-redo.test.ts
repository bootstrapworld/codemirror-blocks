/** @jest-environment jsdom */
// @ts-nocheck
// PORTED from packages/codemirror-blocks/spec/undo-redo-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.
import wescheme from "../compat/wescheme";

import {
  cmd_ctrl,
  teardown,
  mouseDown,
  keyDown,
  mountCMB,
} from "../compat/test-utils";
import { API } from "../compat/test-utils";
import { ASTNode } from "../compat/test-utils";

let cmb: API;

const currentFirstRoot = () => cmb.getAst().rootNodes[0];
const undo = (node?: ASTNode) => keyDown("Z", cmd_ctrl, node);
const redo = (node?: ASTNode) => keyDown("Y", { ctrlKey: true }, node);

beforeEach(async () => {
  cmb = mountCMB(wescheme).cmb;
});

afterEach(teardown);

it("make sure edits can be properly undone/redone from the top level", () => {
  // initialize the document
  cmb.setValue(`A\nB\n`);
  cmb.clearHistory();
  expect(cmb.historySize()).toEqual({ undo: 0, redo: 0 });

  // change (1): cut first root
  mouseDown(currentFirstRoot()); // focus on the 1st root
  keyDown(" ", {}, currentFirstRoot());
  keyDown("X", cmd_ctrl, currentFirstRoot());
  expect(cmb.getValue()).toEqual("\nB\n");
  expect(cmb.historySize()).toEqual({ undo: 1, redo: 0 });

  // initiate undo from the top-level
  cmb.setCursor({ line: 1, ch: 0 });
  undo();
  expect(cmb.getValue()).toEqual("A\nB\n");
  expect(cmb.historySize()).toEqual({ undo: 0, redo: 1 });

  // initiate redo from the top-level
  cmb.setCursor({ line: 1, ch: 0 });
  redo();
  expect(cmb.getValue()).toEqual("\nB\n");
  expect(cmb.historySize()).toEqual({ undo: 1, redo: 0 });
});

describe("the AST stays in sync with the text", () => {
  const astText = () => cmb.getAst().toString();

  it("through an undo and a redo", () => {
    cmb.setValue(`A\nB\n`);
    cmb.clearHistory();
    mouseDown(currentFirstRoot());
    keyDown(" ", {}, currentFirstRoot());
    keyDown("X", cmd_ctrl, currentFirstRoot());
    expect(cmb.getValue()).toEqual("\nB\n");
    expect(astText()).toEqual("B");

    undo(currentFirstRoot());
    expect(cmb.getValue()).toEqual("A\nB\n");
    expect(astText()).toEqual("A\nB");

    redo(currentFirstRoot());
    expect(cmb.getValue()).toEqual("\nB\n");
    expect(astText()).toEqual("B");
  });
});
