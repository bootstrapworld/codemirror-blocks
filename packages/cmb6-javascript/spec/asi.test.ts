// Where a `;` must be added so that a change does not glue two statements together (src/asi.ts), one rule at a time.
import { asiChanges } from "../src/asi";

/** `text` with `changes` and what asiChanges adds to them */
function fixed(
  text: string,
  ...changes: { from: number; to: number; insert: string }[]
): string {
  let out = text;
  for (const c of [...asiChanges(text, changes)].reverse())
    out = out.slice(0, c.from) + c.insert + out.slice(c.to);
  return out;
}
const append = (text: string, insert: string) =>
  fixed(text, { from: text.length, to: text.length, insert });

test.each(["[1]", "(f)", "`t`", "+1", "-1", "/re/"])(
  "a line that starts with %s is kept apart",
  (line) => {
    expect(append("a\n", line)).toBe(`a;\n${line}`);
  }
);

test.each([
  ["++i", "a\n"],
  ["--i", "a\n"],
  ["x", "a\n"],
  ["[1]", "a;\n"],
  ["[1]", "a +\n"],
  ["[1]", "f({\n"],
  ["[1]", ""],
  ["[1]", "a"],
])("%s after %j needs nothing", (line, before) => {
  expect(append(before, line)).toBe(before + line);
});

test("comments between the two lines are stepped over", () => {
  expect(append("a // one\n", "[1]")).toBe("a; // one\n[1]");
  expect(append("a /* one */\n", "[1]")).toBe("a; /* one */\n[1]");
  expect(append("a\n", "// two\n/* three */\n[1]")).toBe(
    "a;\n// two\n/* three */\n[1]"
  );
});

test("a // inside a string is not a comment", () => {
  expect(append('a = "x //"\n', "[1]")).toBe('a = "x //";\n[1]');
});

test("a line that only holds comments has no statement to end", () => {
  expect(append("// a\n", "[1]")).toBe("// a\n[1]");
});

test("the ; goes at the end of the inserted text when that is the first statement", () => {
  expect(fixed("[1]\n", { from: 0, to: 0, insert: "a\n" })).toBe("a;\n[1]\n");
});

test("several changes keep their places around an added ;", () => {
  expect(
    fixed(
      "x = 1\ny\nz\n",
      { from: 4, to: 5, insert: "200" },
      { from: 8, to: 9, insert: "(q)" }
    )
  ).toBe("x = 200\ny;\n(q)\n");
});
