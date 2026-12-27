/** @jest-environment jsdom */
/*
 * A correct program has no parse errors however many comments it has (language/skipped-rules.ts): Lezer took the 300th for nesting that is too
 * deep. In block mode one parse error is enough for the editor to refuse to delete, cut and move.
 */
import type { Parser } from "@lezer/common";
import { checkBlockEditor } from "../src/editor/check";
import { withoutSkippedRules } from "../src/language/skipped-rules";
import { key, make, text as textOf } from "./helpers";
import { LANGUAGES } from "./languages";

const parserOf = (id: string): Parser =>
  LANGUAGES.find((l) => l.id === id)!.parser as Parser;
const errors = (parser: Parser, text: string): number => {
  let n = 0;
  parser.parse(text).iterate({ enter: (x) => void (x.type.isError && n++) });
  return n;
};
const times = (n: number, line: (i: number) => string): string =>
  Array.from({ length: n }, (_, i) => line(i)).join("");

/** correct programs with more skipped pieces than Lezer allows of what it takes for nesting */
const LONG: [string, string, string][] = [
  ["python", "comments", times(2000, (i) => `x${i} = 1\n# c\nf(x${i}, 2)\n`)],
  ["python", "blank lines", times(2000, (i) => `x${i} = 1\n\n`)],
  [
    "python",
    "comments in a body",
    `def f():\n${times(4000, (i) => `    x${i} = 1\n    # c\n`)}`,
  ],
  ["cpp", "directives", times(2000, (i) => `#define A${i} ${i}\n`)],
  [
    "javascript",
    "comments",
    `function f() {\n${times(2000, (i) => `x = ${i};\n/* c */\n`)}}\n`,
  ],
  [
    "css",
    "comments",
    `@media print {\n${times(2000, (i) => `a${i} { color: red; }\n/* c */\n`)}}\n`,
  ],
  [
    "rust",
    "comments",
    `fn main() {\n${times(2000, (i) => `x = ${i};\n/* c */\n`)}}\n`,
  ],
  [
    "go",
    "comments",
    `package main\n\nfunc main() {\n${times(2000, (i) => `x = ${i}\n/* c */\n`)}}\n`,
  ],
];

it.each(LONG)("%s: many %s are no parse errors", (id, _, text) => {
  // (when Lezer itself no longer reports any, language/skipped-rules.ts can go)
  expect(errors(parserOf(id), text)).toBeGreaterThan(0);
  expect(errors(withoutSkippedRules(parserOf(id)), text)).toBe(0);
});

it("nesting that is too deep is still cut off where Lezer does it", () => {
  for (const id of ["python", "javascript"]) {
    const text = `x = 1${times(4000, (i) => ` + ${i}`)}\n`;
    const raw = parserOf(id).parse(text);
    expect(errors(parserOf(id), text)).toBeGreaterThan(0);
    expect(withoutSkippedRules(parserOf(id)).parse(text).toString()).toBe(
      raw.toString()
    );
  }
});

it.each(LANGUAGES.map((l) => [l.id, l] as const))(
  "%s: a short program is read as before, and the parser is the same one each time",
  (_, l) => {
    const parser = l.parser as Parser;
    const ours = withoutSkippedRules(parser);
    expect(withoutSkippedRules(parser)).toBe(ours);
    expect(withoutSkippedRules(ours)).toBe(ours);
    for (const text of [l.sample, l.constructs ?? ""])
      expect(ours.parse(text).toString()).toBe(parser.parse(text).toString());
  }
);

it("a block of a long Python program with comments can be deleted", () => {
  const text = times(700, (i) => `x${i} = 1\n# c\n`);
  const ed = make("python", text);
  // (a comment on a line of its own is a block too)
  const block = ed.roots()[2];
  expect(text.slice(block.from, block.to)).toBe("x1 = 1");
  ed.focusNode(block);
  key(ed.renderer.element(block)!, " ");
  key(ed.renderer.element(block)!, "Delete");
  expect(textOf(ed)).not.toContain("x1 = 1");
  expect(textOf(ed)).toContain("x699 = 1");
  expect(checkBlockEditor(ed)).toEqual([]);
});
