/** @jest-environment jsdom */
// PORTED from packages/codemirror-blocks/spec/toolbar-drag-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.

import wescheme from "../compat/wescheme";
import { mountCMB, teardown } from "../compat/test-utils";
import { API } from "../compat/test-utils";
import { drag, getNodeLabeled } from "../compat/dnd";
import { toolbarPrimitive } from "../compat/gestures";

// Scenarios from the old Editor-test-old.js / PrimitiveBlock-test-old.js
// (issue #376): picking a block out of the toolbar and dragging it into the
// editor, as the toolbar is searched, clicked and dragged from repeatedly.

let cmb: API;
beforeEach(() => {
  cmb = mountCMB(wescheme).cmb;
});
afterEach(() => {
  teardown();
});

const primitive = (name: string) => toolbarPrimitive(name) as HTMLElement;

describe("dragging from the toolbar repeatedly", () => {
  it("leaves the primitive in the toolbar, and each drop is its own block", () => {
    cmb.setValue("(f x y)");
    drag(primitive("sqrt")).dropOnto(getNodeLabeled(/^x,/));
    drag(primitive("sqrt")).dropOnto(getNodeLabeled(/^y,/));
    expect(cmb.getValue()).toBe("(f sqrt sqrt)");
    expect(primitive("sqrt")).toBeInTheDocument();
    const ids = [...cmb.getAst().rootNodes[0].children()].map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("drops different primitives into different places", () => {
    cmb.setValue("(f x y)");
    drag(primitive("sqrt")).dropOnto(getNodeLabeled(/^x,/));
    drag(primitive("sqr")).dropOnto(getNodeLabeled(/^y,/));
    expect(cmb.getValue()).toBe("(f sqrt sqr)");
  });
});

describe("dropping a toolbar primitive into a nested expression", () => {
  it("replaces a deeply nested literal and keeps the rest intact", () => {
    cmb.setValue("(f (g (h x)) y)");
    drag(primitive("sqrt")).dropOnto(getNodeLabeled(/^x,/));
    expect(cmb.getValue()).toBe("(f (g (h sqrt)) y)");
    expect(cmb.getAst().rootNodes).toHaveLength(1);
  });
});
