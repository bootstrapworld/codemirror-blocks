import { asiChanges } from "@bootstrapworld/cmb6-javascript";

const apply = (t: string, cs: { from: number; to: number; insert: string }[]) =>
  [...cs]
    .reverse()
    .reduce((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), t);

describe("asiChanges", () => {
  it("adds a semicolon to the statement a moved [ line would join", () => {
    const t = "a = 1\nb = 2\n[1, 2].map(f)\n";
    // move `b = 2` below the array line: `a = 1` + `[1, 2]...` would join
    const cs = [
      { from: 6, to: 12, insert: "" },
      { from: 26, to: 26, insert: "b = 2\n" },
    ];
    expect(apply(t, asiChanges(t, cs))).toBe("a = 1;\n[1, 2].map(f)\nb = 2\n");
  });
  it("adds one to the moved statement when what follows starts with (", () => {
    const t = "(f)()\nx = 1\ny = 2\n";
    const cs = [
      { from: 12, to: 18, insert: "" },
      { from: 0, to: 0, insert: "y = 2\n" },
    ];
    expect(apply(t, asiChanges(t, cs))).toBe("y = 2;\n(f)()\nx = 1\n");
  });
  it("puts the semicolon before a comment, never after it (soak seed 13000989)", () => {
    const t = "a = 1 // one\n// two\nb = 2;\n[1];\n";
    // `b = 2;` moves to the front: `[1];` now follows the comment lines
    const cs = [
      { from: 20, to: 27, insert: "" },
      { from: 0, to: 0, insert: "b = 2;\n" },
    ];
    expect(apply(t, asiChanges(t, cs))).toBe(
      "b = 2;\na = 1; // one\n// two\n[1];\n"
    );
  });
  it("sees a `[` line past the comment lines that come before it (soak seeds 244087, 426974, 303039)", () => {
    // `true` + `// TODO` + `[1, 2]` is the index `true[1, 2]` with a comment in it: the comment is no longer one of the program's
    const t = "// TODO\n[1, 2]\ntrue\ntrue;\n";
    // (`true` moves above the comment: the comment and the array now follow it)
    const cs = [
      { from: 16, to: 21, insert: "" },
      { from: 0, to: 0, insert: "true\n" },
    ];
    expect(apply(t, asiChanges(t, cs))).toBe("true;\n// TODO\n[1, 2]\ntrue;\n");
    const block = "/* c */\n[1]\nx\nx;\n";
    expect(
      apply(
        block,
        asiChanges(block, [
          { from: 12, to: 14, insert: "" },
          { from: 0, to: 0, insert: "x\n" },
        ])
      )
    ).toBe("x;\n/* c */\n[1]\nx;\n");
  });
  it("leaves text alone that already has semicolons", () => {
    const t = "a;\n[1];\n";
    expect(asiChanges(t, [{ from: 0, to: 3, insert: "" }])).toEqual([
      { from: 0, to: 3, insert: "" },
    ]);
  });
});
