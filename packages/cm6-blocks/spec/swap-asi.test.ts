// A swap across slots in JavaScript with no semicolons adds the `;` that keeps a line starting with `[`, `(` or a backtick from joining the
// statement before it (`swapWithAsi`, used by `moveNodesBy`). Swaps across slots seldom happen in JavaScript (the text between the two has to be
// white space, commas and semicolons), so the rule is tested on the change itself.
import { swapWithAsi } from "../src/node-edit";

const apply = (
  text: string,
  c: { from: number; to: number; insert: string }
): string => text.slice(0, c.from) + c.insert + text.slice(c.to);

describe("swapWithAsi", () => {
  test("a `;` goes before the swap's text, and the nodes' shift grows by it", () => {
    const text = "g()\nh\n[1]\n";
    // (swap `h` and `[1]`: the array then follows `g()`)
    const change = { from: 4, to: 9, insert: "[1]\nh" };
    const r = swapWithAsi(text, change, 4);
    expect(apply(text, r.change)).toBe("g();\n[1]\nh\n");
    expect(r.shift).toBe(5);
  });

  test("a `;` goes inside the swap's text when the statement that needs it moves too", () => {
    const text = "[1]\nh\nz\n";
    const change = { from: 0, to: 5, insert: "h\n[1]" };
    const r = swapWithAsi(text, change, 4);
    expect(apply(text, r.change)).toBe("h;\n[1]\nz\n");
    expect(r.shift).toBe(4);
  });

  test("a parenthesis and a template literal are kept apart too", () => {
    for (const open of ["(a)", "`t`"]) {
      const text = `g()\nh\n${open}\n`;
      const change = { from: 4, to: 5 + 1 + open.length, insert: `${open}\nh` };
      expect(apply(text, swapWithAsi(text, change, 0).change)).toBe(
        `g();\n${open}\nh\n`
      );
    }
  });

  test("a swap that joins nothing is left as it is", () => {
    const text = "a\nb\nc\n";
    const change = { from: 0, to: 3, insert: "b\na" };
    const r = swapWithAsi(text, change, 2);
    expect(r.change).toBe(change);
    expect(r.shift).toBe(2);
  });

  test("a statement that already ends with `;` needs none", () => {
    const text = "g();\nh;\n[1];\n";
    const change = { from: 5, to: 11, insert: "[1];\nh;" };
    expect(swapWithAsi(text, change, 0).change).toBe(change);
  });
});
