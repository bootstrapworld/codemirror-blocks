/** @jest-environment jsdom */
// @ts-nocheck
// PORTED from packages/codemirror-blocks/spec/nodes-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.
import wescheme from "../compat/wescheme";

import { mountCMB, teardown } from "../compat/test-utils";

/**
 * What each kind of block says to a screenreader (the short description, the
 * aria-label, and the longer one used when a block is read from further up the
 * tree) and that each one draws.
 */

describe("what a block looks like", () => {
  // edited: spoken words come from the language table (the old test compared with node.shortDescription(), which is the old words)
  const labels: Record<string, string[]> = {
    "(f x y)": ["a f expression with 2 inputs"],
    "(f x)": ["a f expression with 1 input"],
    "(f (g (h (i 1))))": ["a f expression with 1 input"],
    "(define x 5)": ["x: value definition"],
    "(define x (f 1))": ["x: value definition"],
    "(define (f a b) (+ a b))": [
      "f: function definition with 2 arguments: a and b",
    ],
    "(lambda (x y) (+ x y))": ["function of (x y) returning (+ x y)"],
    "(cond [(> 1 2) 3] [else 4])": ["cond with 2 clauses"],
    "(if 1 2 3)": ["if 1, then 2, else 3"],
    "(begin 1 2)": ["a begin expression with 2 inputs"],
    "(when 1 2)": ["a when expression with 2 inputs"],
    "(unless 1 2)": ["a unless expression with 2 inputs"],
    "(let ([a 1]) a)": ["a let expression with 2 inputs"],
    "(define-struct p (x y))": ["a define-struct expression with 2 inputs"],
    "...": ["..., a blank"],
    "(lambda x x)": ["function of x returning x"],
    "(else)": ["a else expression with 0 inputs"],
    "(f x)\n(g y)": [
      "a f expression with 1 input",
      "a g expression with 1 input",
    ],
    "42": ["42, a number"],
    '"hi"': ['"hi", a string'],
  };

  it.each(Object.keys(labels))(
    "%s is drawn, labelled with what it says",
    (code) => {
      const { cmb } = mountCMB(wescheme);
      cmb.setValue(code);
      const roots = [
        ...document.querySelectorAll('[role="treeitem"][aria-level="1"]'),
      ];
      expect(roots.map((e) => e.getAttribute("aria-label"))).toEqual(
        labels[code]
      );
      teardown();
    }
  );

  // EDITED (b): the old table drew a cond as `.blocks-cond-table` with `.blocks-cond-row`s; here a cond is `.blocks-cond` with `.blocks-clause` children (the parts are still inside it)

  it("draws the parts of a block inside it", () => {
    const { cmb } = mountCMB(wescheme);
    cmb.setValue("(cond [(> 1 2) 3] [else 4])");
    const text = document.querySelector(".blocks-cond")?.textContent;
    expect(text).toContain(">");
    expect(text).toContain("else");
    expect(document.querySelectorAll(".blocks-clause")).toHaveLength(2);
    teardown();
  });
});
