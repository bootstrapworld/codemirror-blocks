/** @jest-environment jsdom */
/*
 * The comment-block rule of a move (doc/experiments/cm6-plain-mode.md): a run of own-line comments moves as one unit and its lines never change
 * order. Moving some lines of a block and leaving the rest is refused; moving the whole block (or the node it sits above) is not.
 */
import { make } from "./helpers";
import { FIX_ERRORS } from "../src/edit-guard";

const alt = (view: { contentDOM: HTMLElement }, k: string, code = k): void => {
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: k,
      code,
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
};

const PROG = "(a)\n; one\n; two\n(b)\n(c)\n";

describe("a comment block is not split by a move", () => {
  test("one line of a block does not move", () => {
    const ed = make("scheme", PROG);
    ed.setMode("structured");
    const at = PROG.indexOf("; one");
    ed.view.dispatch({ selection: { anchor: at, head: at + 5 } });
    alt(ed.view, "PageDown");
    expect(ed.view.state.doc.toString()).toBe(PROG);
    expect(ed.said[ed.said.length - 1]).toMatch(/comment line belongs/);
    expect(ed.said[ed.said.length - 1]).not.toBe(FIX_ERRORS);
  });

  test("a node moves with its block and the lines stay in order", () => {
    const ed = make("scheme", PROG);
    ed.setMode("structured");
    const at = PROG.indexOf("(b)");
    ed.view.dispatch({ selection: { anchor: at, head: at + 3 } });
    alt(ed.view, "PageDown");
    const t = ed.view.state.doc.toString();
    expect(t.indexOf("; one")).toBeLessThan(t.indexOf("; two"));
    expect(t.split("\n").filter((l) => l.startsWith(";"))).toEqual([
      "; one",
      "; two",
    ]);
  });
});

describe("a move hops over a whole comment block", () => {
  test("a function moved up past a block of free comment lines goes above all of them (Python)", () => {
    // (a blank line below the block: the lines go with no node, and each would be its own sibling)
    const t = "x = 1\n\n# one\n# two\n# three\n\ndef f():\n    pass\n";
    const ed = make("python", t);
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: t.indexOf("def f") + 1 } });
    alt(ed.view, " ", "Space");
    alt(ed.view, "PageUp", "PageUp");
    const out = ed.view.state.doc.toString();
    // the three lines are still together, in one run
    expect(out).toMatch(/# one\n# two\n# three/);
    expect(out.indexOf("def f")).toBeLessThan(out.indexOf("# one"));
  });
});
