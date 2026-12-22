// What taking blocks out of their lists changes in the text (`removeChanges`, src/language/writing.ts), worked out from the text alone: there is
// no editor here.
import { applyChanges } from "../src/feedback/activity";
import { lezerLanguage } from "../src/language/lezer";
import { removeChanges } from "../src/language/writing";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { LANGUAGES } from "./languages";

/** the changes that remove the blocks of `text` that read `what` (the outermost of each, `x#2` for the second one) */
function changes(lang: string, text: string, what: string[]) {
  const entry = LANGUAGES.find((l) => l.id === lang)!;
  const parser = entry.parser as Parameters<typeof lezerLanguage>[0];
  const all: BNode[] = [];
  for (const r of lezerLanguage(parser, entry.table).parse(text))
    walk(r, (n) => void all.push(n));
  const blocks = what.map((w) => {
    const [, src, nth] = /^([^]*?)(?:#(\d))?$/.exec(w)!;
    const found = all.filter((n) => text.slice(n.from, n.to).trim() === src);
    const n = found[nth ? +nth - 1 : 0];
    if (!n) throw new Error(`no block \`${w}\``);
    return n;
  });
  return removeChanges(blocks, text);
}
const without = (lang: string, text: string, what: string[]): string =>
  applyChanges(text, changes(lang, text, what));

test.each<[string, string, string, string[], string]>([
  // a block of the list stays after the run
  ["the first goes with its comma", "python", "f(a, b, c)", ["a"], "f(b, c)"],
  ["one in the middle", "python", "f(a, b, c)", ["b"], "f(a, c)"],
  ["neighbours are one run", "python", "f(a, b, c)", ["a", "b"], "f(c)"],
  ["two runs", "python", "f(a, b, c, d)", ["a", "c"], "f(b, d)"],
  ["in any order", "python", "f(a, b, c, d)", ["c", "a"], "f(b, d)"],
  ["no commas", "scheme", "(+ 1 2 3)", ["2"], "(+ 1 3)"],
  // the run is the end of the list
  ["the last takes the comma before", "python", "f(a, b)", ["b"], "f(a)"],
  ["the last two", "python", "f(a, b, c)", ["b", "c"], "f(a)"],
  ["never `(+ 1 )`", "scheme", "(+ 1 2)", ["2"], "(+ 1)"],
  // the run is the whole list
  ["nothing between the brackets", "python", "f(a, b)", ["a", "b"], "f()"],
  ["nor the lines there", "python", "f(\n    a,\n    b,\n)", ["a", "b"], "f()"],
  ["the blank before it goes", "scheme", "(h 4)", ["4"], "(h)"],
])("%s", (_name, lang, text, what, want) => {
  expect(without(lang, text, what)).toBe(want);
});

describe("statements that own their line break", () => {
  const body = "def f():\n    a = 1\n    b = 2\n    c = 3\n";
  test("the first of a body", () => {
    expect(without("python", body, ["a = 1"])).toBe(
      "def f():\n    b = 2\n    c = 3\n"
    );
  });
  test("the last of a body leaves no blank line", () => {
    expect(without("python", body, ["c = 3"])).toBe(
      "def f():\n    a = 1\n    b = 2\n"
    );
  });
  test("compound statements at the end go with their whole lines, as one change", () => {
    const text =
      "def f():\n    a = 1\n    if x:\n        b\n    while y:\n        c\n";
    const what = ["if x:\n        b", "while y:\n        c"];
    expect(changes("python", text, what)).toEqual([
      { from: text.indexOf("    if"), to: text.length, insert: "" },
    ]);
    expect(without("python", text, what)).toBe("def f():\n    a = 1\n");
  });
});

describe("line breaks and blanks", () => {
  test("a statement after a compound one, which ends in a line break of its own, takes its line", () => {
    const text = "if a:\n    for x in y:\n        b\n    c\n";
    expect(without("python", text, ["c"])).toBe(
      "if a:\n    for x in y:\n        b\n"
    );
  });
  test("the only statement of a body leaves its indentation (a blank goes there)", () => {
    expect(without("python", "def f():\n    a\n", ["a"])).toBe(
      "def f():\n    \n"
    );
  });
  test("what a comment kept apart is still apart", () => {
    expect(without("html", "<p>a<!-- c --><b></b></p>", ["<!-- c -->"])).toBe(
      "<p>a <b></b></p>"
    );
  });
  test("nothing is put after a comma or a bracket", () => {
    const text = "[1,/* c */ 2, 3];";
    expect(without("javascript", text, ["/* c */", "2"])).toBe("[1,3];");
    expect(without("javascript", "[/* c */ 2];", ["/* c */"])).toBe("[2];");
  });
});

describe("a part written with a sign of its own", () => {
  test("a default value goes with its `=`", () => {
    expect(without("python", "def f(a=1, b=2):\n    pass\n", ["1"])).toBe(
      "def f(a, b=2):\n    pass\n"
    );
  });
  test("an annotation goes with its `:`", () => {
    expect(without("python", "def f(a: int = 2):\n    pass\n", ["int"])).toBe(
      "def f(a = 2):\n    pass\n"
    );
    expect(without("pyret", "fun f(a :: Number): a end", ["Number"])).toBe(
      "fun f(a): a end"
    );
  });
});

describe("a sign stays", () => {
  test("where the block has a keyword (`let`)", () => {
    expect(without("javascript", "let y = 5;", ["5"])).toBe("let y =;");
  });
  test("where more than the sign is between it and the part before", () => {
    expect(without("python", "def f(a=(1)):\n    pass\n", ["1"])).toBe(
      "def f(a=()):\n    pass\n"
    );
    expect(without("go", "func f() {\n\ta /* c */ := 1\n}", ["1"])).toBe(
      "func f() {\n\ta /* c */ := \n}"
    );
  });
});

describe("the parts of a slice", () => {
  test.each<[string, string[], string]>([
    ["x[1:2]", ["1"], "x[:2]"],
    ["x[1:2]", ["2"], "x[1:]"],
    ["x[1:2, 3]", [":"], "x[1, 2, 3]"],
    ["x[1:2, 3]", ["2"], "x[1:3]"],
    ["x[1, 2, 3]", ["2"], "x[1, 3]"],
    ["x[ : ]", [":"], "x[]"],
  ])("%s without %j", (text, what, want) => {
    expect(without("python", text, what)).toBe(want);
  });
});

describe("what is not the list's to take", () => {
  test("a comment between the blocks stays", () => {
    const text = "f(a, // one\n  b);";
    expect(without("javascript", text, ["b"])).toContain("// one");
    expect(without("javascript", text, ["a"])).toContain("// one");
  });
  test("brackets that are not a block stay", () => {
    expect(without("python", "f((a), b)", ["a"])).toBe("f((), b)");
    expect(without("python", "f(a, (b))", ["b"])).toBe("f(a, ())");
    expect(without("python", "x = 1 - (y)", ["-", "y"])).toBe("x = 1 ()");
  });
  test("a comment inside the block that goes is not a block after it", () => {
    const text = "a { color: b /* c */ red, 3px; }";
    expect(without("css", text, ["b /* c */ red"])).toBe("a { color: , 3px; }");
  });
  test("a comment inside the block before it goes alone", () => {
    const text = "a { transition: opacity 1s, color /* c */ 2s; }";
    expect(without("css", text, ["/* c */"])).toBe(
      "a { transition: opacity 1s, color  2s; }"
    );
  });
  test("a comma that is a block of its own stays (a text that does not parse)", () => {
    expect(without("csharp", "B,\n// note\nx => 1;", ["B"])).toBe(
      ",\n// note\nx => 1;"
    );
  });
  test("a stray sign in a text that does not parse stays", () => {
    expect(without("json", "[1, ; 2]", ["1"])).toContain(";");
    expect(without("json", "[1, ; 2]", ["2"])).toContain(";");
  });
});

describe("top-level blocks", () => {
  test("only the text of the block goes: its line stays", () => {
    expect(without("scheme", "(f 1)\n(g 2)\n(h 3)", ["(g 2)"])).toBe(
      "(f 1)\n\n(h 3)"
    );
  });
  test("one of two blanks around it goes", () => {
    expect(without("scheme", "a b c", ["b"])).toBe("a c");
    expect(without("scheme", "a b c", ["a"])).toBe("b c");
    expect(without("scheme", "a b c", ["a", "b", "c"])).toBe("");
  });
  test("with blocks of a list at the same time", () => {
    expect(without("scheme", "(f 1 2)\nx", ["x", "1"])).toBe("(f 2)\n");
  });
});

test("nothing to remove is no change", () => {
  expect(changes("scheme", "(f 1)", [])).toEqual([]);
});
