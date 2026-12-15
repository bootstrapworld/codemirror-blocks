// A swap across slots in JavaScript with no semicolons adds the `;` that keeps a line starting with `[`, `(` or a backtick from joining the
// statement before it (`swapAdjusted`, used by `moveNodesBy`). Swaps across slots seldom happen in JavaScript (the text between the two has to be
// white space, commas and semicolons), so the rule is tested on the change itself.
import { asiChanges } from "@bootstrapworld/cmb6-javascript";
import { swapAdjusted } from "../../cm6-blocks/src/input/node-edit";

const apply = (
  text: string,
  c: { from: number; to: number; insert: string }
): string => text.slice(0, c.from) + c.insert + text.slice(c.to);

describe("swapAdjusted", () => {
  test("a `;` goes before the swap's text, and the nodes' shift grows by it", () => {
    const text = "g()\nh\n[1]\n";
    // (swap `h` and `[1]`: the array then follows `g()`)
    const change = { from: 4, to: 9, insert: "[1]\nh" };
    const r = swapAdjusted(asiChanges, text, change, 4);
    expect(apply(text, r.change)).toBe("g();\n[1]\nh\n");
    expect(r.shift).toBe(5);
  });

  test("a `;` goes inside the swap's text when the statement that needs it moves too", () => {
    const text = "[1]\nh\nz\n";
    const change = { from: 0, to: 5, insert: "h\n[1]" };
    const r = swapAdjusted(asiChanges, text, change, 4);
    expect(apply(text, r.change)).toBe("h;\n[1]\nz\n");
    expect(r.shift).toBe(4);
  });

  test("with the nodes' start given, the shift is where they end up: a `;` between the two swapped statements comes before them", () => {
    // (soak seed 69537: `[1, 2]` moved down past `true\n[1, 2]`, which is an index expression, got `;` between them, and the
    // selection was left one character early)
    const text = "[1, 2]\ntrue\n[1, 2]";
    const change = { from: 0, to: 18, insert: "true\n[1, 2]\n[1, 2]" };
    const r = swapAdjusted(asiChanges, text, change, 12, 0);
    const out = apply(text, r.change);
    expect(out).toBe("true;\n[1, 2];\n[1, 2]");
    expect(out.slice(r.shift, r.shift + 6)).toBe("[1, 2]");
    expect(r.shift).toBe(14);
    // (nothing added: the shift is the one given)
    const t2 = "a\nb\nc\n";
    expect(
      swapAdjusted(asiChanges, t2, { from: 0, to: 3, insert: "b\na" }, 2, 0)
        .shift
    ).toBe(2);
    // (a `;` added before the nodes, outside the swapped text)
    const t3 = "g()\nh\n[1]\n";
    const r3 = swapAdjusted(
      asiChanges,
      t3,
      { from: 4, to: 9, insert: "[1]\nh" },
      4,
      4
    );
    expect(apply(t3, r3.change).slice(4 + r3.shift, 4 + r3.shift + 1)).toBe(
      "h"
    );
    expect(r3.shift).toBe(5);
  });

  test("a statement that holds a line break before a `[` is one piece: the `;` is not put inside it (soak seeds 332953, 172552)", () => {
    // (`f()\n[1, 2]` is the index `f()[1, 2]`; swapped with `f()` it is `f()` + `f()\n[1, 2]`, which needs nothing)
    const text = "f()\n[1, 2]\nf()\n";
    const change = { from: 0, to: 14, insert: "f()\nf()\n[1, 2]" };
    const parts = ["f()", "\n", "f()\n[1, 2]"];
    expect(
      apply(text, swapAdjusted(asiChanges, text, change, 0, 0, parts).change)
    ).toBe("f()\nf()\n[1, 2]\n");
    // (the pieces are the swapped texts: with the lines as the pieces, the break inside the index was taken for a join)
    expect(apply(text, swapAdjusted(asiChanges, text, change, 0).change)).toBe(
      "f()\nf();\n[1, 2]\n"
    );
  });

  test("a parenthesis and a template literal are kept apart too", () => {
    for (const open of ["(a)", "`t`"]) {
      const text = `g()\nh\n${open}\n`;
      const change = { from: 4, to: 5 + 1 + open.length, insert: `${open}\nh` };
      expect(
        apply(text, swapAdjusted(asiChanges, text, change, 0).change)
      ).toBe(`g();\n${open}\nh\n`);
    }
  });

  test("a swap that joins nothing is left as it is", () => {
    const text = "a\nb\nc\n";
    const change = { from: 0, to: 3, insert: "b\na" };
    const r = swapAdjusted(asiChanges, text, change, 2);
    expect(r.change).toBe(change);
    expect(r.shift).toBe(2);
  });

  test("a statement that already ends with `;` needs none", () => {
    const text = "g();\nh;\n[1];\n";
    const change = { from: 5, to: 11, insert: "[1];\nh;" };
    expect(swapAdjusted(asiChanges, text, change, 0).change).toBe(change);
  });
});
