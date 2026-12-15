/** @jest-environment jsdom */
/*
 * The comment-block rule of a move (doc/experiments/cm6-plain-mode.md): a run of own-line comments moves as one unit and its lines never change
 * order. Moving some lines of a block and leaving the rest is refused; moving the whole block (or the node it sits above) is not.
 */
import { make } from "./helpers";
import { FIX_ERRORS } from "../src/input/edit-guard";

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

describe("a Python statement owns its line break (soak seed 13103843)", () => {
  test("a comment on the line after a statement is not that statement's: it stays with the block below", () => {
    const t = "if h:\n    g = 1\n# a b c\nfor y in z:\n    f = 1\n";
    const ed = make("python", t);
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: 0, head: t.indexOf("# a b c") } });
    alt(ed.view, "PageDown");
    expect(ed.view.state.doc.toString()).toMatch(
      /^\n?# a b c\nfor y in z:\n {4}f = 1\n+if h:\n {4}g = 1\n*$/
    );
  });
});

describe("a string with no closing quote (soak seed 13104579)", () => {
  test("a node is not swapped past an unclosed single-quoted string", () => {
    const t = "f(\n    [1],\n 'a b\n)\n";
    const ed = make("javascript", t);
    ed.setMode("structured");
    ed.view.dispatch({ selection: { anchor: t.indexOf("'a") + 2 } });
    alt(ed.view, "PageUp");
    expect(ed.view.state.doc.toString()).toBe(t);
    expect(ed.said[ed.said.length - 1]).toMatch(/not closed/);
  });
});

describe("a moved node is not glued to a word beside it (soak seed 14003230)", () => {
  test("a node moved up to where a comment abuts the head word keeps a space", () => {
    const t = "(def; c\n (y x) 40)\n";
    const ed = make("scheme", t);
    ed.setMode("structured");
    const at = t.indexOf("40");
    ed.view.dispatch({ selection: { anchor: at, head: at + 2 } });
    alt(ed.view, "PageUp");
    expect(ed.view.state.doc.toString()).not.toMatch(/def40/);
  });
});

describe("an infix operator stays between its operands (soak seed 15007531)", () => {
  test.each(["python", "javascript"])(
    "%s: a * b does not become * a b",
    (l) => {
      const t = "h * k\n";
      const ed = make(l, t);
      ed.setMode("structured");
      ed.view.dispatch({ selection: { anchor: 2, head: 3 } });
      alt(ed.view, "PageUp");
      expect(ed.view.state.doc.toString()).toBe(t);
      expect(ed.said[ed.said.length - 1]).toMatch(/operator/);
    }
  );
});
