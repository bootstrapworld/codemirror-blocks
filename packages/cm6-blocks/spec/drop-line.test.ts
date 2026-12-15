import { dropLineAt } from "../src/draw/drop-line";

describe("dropLineAt: where a drop on whitespace lands", () => {
  test("text before the position on its line: the block goes below it", () => {
    expect(dropLineAt("(f 1)\n(g 2)", 5)).toBe("below");
    expect(dropLineAt("(f 1)   \n(g 2)", 7)).toBe("below");
  });
  test("only text after: the block goes above it", () => {
    expect(dropLineAt("   (f 1)", 1)).toBe("above");
    expect(dropLineAt("(a)\n  (f 1)", 4)).toBe("above");
  });
  test("a blank line, an empty document, the end after a final newline: here", () => {
    expect(dropLineAt("(a)\n\n(b)", 4)).toBe("here");
    expect(dropLineAt("", 0)).toBe("here");
    expect(dropLineAt("(a)\n", 4)).toBe("here");
  });
});
