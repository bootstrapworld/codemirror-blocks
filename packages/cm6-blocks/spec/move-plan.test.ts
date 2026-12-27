// What a move changes in the text (src/model/move-plan.ts), worked out from the text alone: there is no editor here.
import { createComments } from "../src/editor/comments";
import { lezerLanguage, type BlockTable } from "../src/language/lezer";
import { createChanges } from "../src/model/changes";
import { walk } from "../src/model/doc";
import { createGlue } from "../src/model/glued";
import {
  createMovePlanner,
  type MovePlan,
  type MoveTarget,
} from "../src/model/move-plan";
import type { BNode, Slot } from "../src/model/types";
import { LANGUAGES } from "./languages";

/** the blocks of a program, and the planner for it */
function program(lang: string, text: string, own: Partial<BlockTable> = {}) {
  const entry = LANGUAGES.find((l) => l.id === lang)!;
  const parser = entry.parser as Parameters<typeof lezerLanguage>[0];
  const table: BlockTable = { ...entry.table, ...own };
  const language = lezerLanguage(parser, table);
  const roots = language.parse(text);
  const all = { kind: "program", from: 0, to: text.length } as BNode;
  const top: Slot = { name: "roots", kind: "list", owner: all, nodes: roots };
  const tree = {
    table,
    text: () => text,
    parentOf: (n: BNode) => n.parent ?? (n === all ? null : all),
    slotOf: (n: BNode) => n.slot ?? (n === all ? null : top),
  };
  const comments = createComments({ ...tree, parser });
  const glue = createGlue({
    errs: () => [],
    slice: (from, to) => text.slice(from, to),
    slotOf: tree.slotOf,
  });
  const edits = createChanges({
    ...tree,
    ...comments,
    language,
    docLength: () => text.length,
    tree: () => parser.parse(text),
    roots: () => roots,
    topSlot: () => top,
    glue,
  });
  const textOf = (n: BNode): string => text.slice(n.from, n.to).trimEnd();
  /** the outermost block whose text is `src` */
  const block = (src: string): BNode => {
    const found: BNode[] = [];
    for (const r of roots) walk(r, (n) => void found.push(n));
    const n = found.find((x) => textOf(x) === src);
    if (!n) throw new Error(`no block \`${src}\``);
    return n;
  };
  /** `before x`, `after x`: the gap of x's list beside it; `into x`: its place; a number: a bare place of the program */
  const target = (where: string | number): MoveTarget => {
    if (typeof where === "number") return { at: where };
    const [, how, src] = /^(before|after|into) ([^]*)$/.exec(where)!;
    const n = block(src);
    if (how === "into") return { blank: n };
    const slot = tree.slotOf(n)!;
    return { slot, index: slot.nodes.indexOf(n) + (how === "after" ? 1 : 0) };
  };
  const plan = createMovePlanner({ ...tree, ...comments, glue, edits });
  return {
    textOf,
    move: (what: string | string[], where: string | number, close = false) =>
      plan([what].flat().map(block), target(where), close),
  };
}

const apply = (text: string, { changes }: MovePlan): string =>
  changes.reduceRight(
    (t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to),
    text
  );

/** the text after the move; each block has to start where the plan says that it lands */
function moved(
  lang: string,
  text: string,
  what: string | string[],
  where: string | number,
  close = false
): string {
  const p = program(lang, text);
  const plan = p.move(what, where, close)!;
  const now = apply(text, plan);
  for (const { node, at } of plan.moved) {
    const line = p.textOf(node).split("\n")[0];
    expect(now.slice(at, at + line.length)).toBe(line);
  }
  const last = [what].flat().pop();
  expect(plan.focus).toBe(
    plan.moved.find((m) => p.textOf(m.node) === last)!.at
  );
  return now;
}

describe("into a list", () => {
  test.each([
    // the separators of the list it leaves and of the one it goes to
    ["scheme", "(f 1 2 3)", "1", "after 3", "(f 2 3 1)"],
    ["scheme", "(f 1 2)\n(g 3)", "3", "before 1", "(f 3 1 2)\n(g)"],
    ["javascript", "f(1, 2, 3);", "1", "after 3", "f(2, 3, 1);"],
    ["javascript", "f(1, 2);\ng(3);", "3", "after 2", "f(1, 2, 3);\ng();"],
    ["python", "f(1, 2)\n", "1", "after 2", "f(2, 1)\n"],
    ["json", '{"a": 1, "b": [2, 3]}', "2", "after 3", '{"a": 1, "b": [3, 2]}'],
    // several blocks: in the order of the text
    ["scheme", "(f 1 2 3)\n(g 4)", ["3", "1"], "before 4", "(f 2)\n(g 1 3 4)"],
  ])("%s: %j, %j goes %s", (lang, text, what, where, want) => {
    // (the last named is not the last of the text in the last row: the focus is checked below)
    if (Array.isArray(what)) what = [...what].sort();
    expect(moved(lang, text, what, where)).toBe(want);
  });

  test("a block that is listed twice moves once", () => {
    expect(moved("python", "a\nb\nc\n", ["a", "a"], "after c", true)).toBe(
      "b\nc\na\n"
    );
  });

  test("the focus goes to the last block in the text, whatever the order they are listed in", () => {
    const p = program("scheme", "(f 1 2 3)\n(g 4)");
    const plan = p.move(["3", "1"], "before 4")!;
    expect(plan.moved.map((m) => p.textOf(m.node))).toEqual(["1", "3"]);
    expect(plan.focus).toBe(plan.moved[1].at);
  });
});

describe("into the place of a block", () => {
  test.each([
    ["scheme", "(f 1 2)\n(g 3)", "1", "into 3", "(f 2)\n(g 1)"],
    // a blank is left where a block has to be
    ["javascript", "x = 1 + 2;", "1", "into 2", "x = ___ + 1;"],
  ])("%s: %j, %s goes %s", (lang, text, what, where, want) => {
    expect(moved(lang, text, what, where)).toBe(want);
  });

  test("the comment above a block stays: a hole takes the block alone", () => {
    expect(moved("python", "# one\na\nf(b)\n", "a", "into b")).toBe(
      "# one\n\nf(a)\n"
    );
  });
});

describe("lines and indentation", () => {
  const body = "if y:\n    if x:\n        a\n    b\nc\n";
  test("a block takes the indentation of the place it goes to", () => {
    expect(moved("python", body, "if x:\n        a", "after c")).toBe(
      "if y:\n    b\nc\nif x:\n    a\n"
    );
    expect(
      moved("python", "if x:\n    a\nif y:\n    b\n", "if x:\n    a", "after b")
    ).toBe("\nif y:\n    b\n    if x:\n        a\n");
  });

  test("the lines of a string are its text: they keep their indentation", () => {
    const s = "s = '''p\n    q'''";
    expect(moved("python", `if y:\n    ${s}\n    b\nc\n`, s, "after c")).toBe(
      `if y:\n    b\nc\n${s}\n`
    );
  });

  test("the line of a block that was alone on it is left blank, or goes with it", () => {
    expect(moved("python", "a\nb\nc\n", "a", "after c")).toBe("\nb\nc\na\n");
    expect(moved("python", "a\nb\nc\n", "a", "after c", true)).toBe(
      "b\nc\na\n"
    );
    // (the last line has no break after it: the one before it goes)
    expect(moved("python", "a\nb\nc", "c", "before a", true)).toBe("c\na\nb");
    // (it was not alone)
    expect(moved("scheme", "(a) (b)\n(c)\n", "(a)", "after (c)", true)).toBe(
      "(b)\n(c)\n(a)\n"
    );
  });

  test("a bare place: on a line of its own", () => {
    expect(moved("scheme", "(a)\n\n(b)\n(c)\n", ["(b)", "(c)"], 4)).toBe(
      "(a)\n(b)\n(c)\n\n\n"
    );
  });
});

describe("the comments of a block go with it", () => {
  test.each([
    ["above it", "# n\na\nb\nc\n", "\nb\nc\n# n\na\n"],
    ["after it on its line", "a # n\nb\nc\n", "\nb\nc\na # n\n"],
  ])("%s", (_, text, want) => {
    expect(moved("python", text, "a", "after c")).toBe(want);
  });

  test("a comment that would swallow what follows goes above the block, on a line of its own", () => {
    const text = "(f x ; n\n 2)\n(g 3 4)\n";
    expect(moved("scheme", text, "x", "after 3")).toBe(
      "(f 2)\n(g 3\n; n\nx 4)\n"
    );
  });

  test("one that goes with no block keeps a blank line after it", () => {
    expect(moved("scheme", "; n\n\n(a)\n(b)\n", "; n", "after (a)")).toBe(
      "\n\n(a)\n; n\n\n(b)\n"
    );
  });

  test("a comment that has the block's own text in it is not taken for the block", () => {
    const text = "# a is first\na\nb\n";
    const plan = program("python", text).move("a", "after b")!;
    expect(apply(text, plan)).toBe("\nb\n# a is first\na\n");
    expect(plan.focus).toBe("\nb\n# a is first\n".length);
  });
});

describe("what a language adds", () => {
  test("CSS: a `;` between declarations, the new last one without", () => {
    const text = "a {\n  x: 1;\n  y: 2;\n  z: 3\n}\n";
    expect(moved("css", text, ["x: 1", "y: 2"], "after z: 3")).toBe(
      "a {\n  z: 3;\n  x: 1;\n  y: 2\n}\n"
    );
  });

  test("SQL: a `;` in the new text itself, before the moved statement", () => {
    const text = "SELECT a FROM t;\nSELECT b FROM t";
    const p = program("sql", text);
    const plan = p.move("SELECT a FROM t;", "after SELECT b FROM t")!;
    const now = apply(text, plan);
    expect(now).toBe("\nSELECT b FROM t;\nSELECT a FROM t;");
    expect(plan.focus).toBe(now.indexOf("SELECT a"));
  });

  test("a sign in the middle of it, and a change that is no longer the same one", () => {
    const text = "a\nb\nc\n";
    const go = (adjust: BlockTable["adjustChanges"]): number[] =>
      program("python", text, { adjustChanges: adjust })
        .move(["a", "b"], "after c")!
        .moved.map((m) => m.at);
    const [a, b] = go((_, cs) => [...cs]);
    expect(
      go((_, cs) =>
        cs.map((c) => ({ ...c, insert: c.insert.replace("a\n", ";;a;\n") }))
      )
    ).toEqual([a + 2, b + 3]);
    expect(go((_, cs) => cs.map((c) => ({ ...c, insert: "" })))).toHaveLength(
      2
    );
  });
});

describe("kept apart from the text beside it", () => {
  test("before a line that has text on it: a line break after the new text", () => {
    const text = "if x:\n    if y:\n        a\nb\nc\n";
    expect(moved("python", text, "c", "after if y:\n        a", true)).toBe(
      "if x:\n    if y:\n        a\n    c\nb\n"
    );
  });

  test("beside a word or a comment with no space between: a space on either side", () => {
    const text = "(f #|n|#x)\n(g 40)\n";
    expect(moved("scheme", text, "40", "before x")).toBe(
      "(f #|n|# 40 x)\n(g)\n"
    );
    expect(moved("javascript", "x=1+2;\nf(3);\n", "3", "into 1")).toBe(
      "x= 3 +2;\nf();\n"
    );
  });

  test("a list's own sign is no part of a word", () => {
    expect(moved("python", "a[:2]\nf(3)\n", "3", "before 2")).toBe(
      "a[:3, 2]\nf()\n"
    );
  });
});

/*
 * Any blocks of a list to any gap of it, also one beside or between them: what stays keeps its order, and the blocks come at the gap in theirs.
 */
describe("within a list, every choice of blocks to every gap", () => {
  const items = ["a1", "b2", "c3", "d4"];
  const choices = Array.from({ length: 15 }, (_, k) =>
    items.filter((_, i) => (k + 1) & (1 << i))
  );
  test.each<[string, string, (list: string[]) => string]>([
    ["scheme", "arguments", (l) => `(f ${l.join(" ")})\n`],
    ["javascript", "arguments", (l) => `f(${l.join(", ")});\n`],
    ["javascript", "a line each", (l) => `f(\n  ${l.join(",\n  ")}\n);\n`],
    [
      "javascript",
      "a line each, the first after the bracket",
      (l) => `f(${l.join(",\n  ")});\n`,
    ],
    [
      "python",
      "a line each, with a comma after the last",
      (l) => `x = [\n    ${l.join(",\n    ")},\n]\n`,
    ],
    ["scheme", "a line each", (l) => `(f ${l.join("\n   ")})\n`],
    [
      "sql",
      "a line each, with the comma before the block",
      (l) => `SELECT ${l.join("\n     , ")}\nFROM t;\n`,
    ],
    [
      "javascript",
      "statements",
      (l) => `if (x) {\n${l.map((n) => `  ${n};\n`).join("")}}\n`,
    ],
    [
      "python",
      "statements",
      (l) => `if x:\n${l.map((n) => `    ${n}\n`).join("")}y\n`,
    ],
    ["css", "values", (l) => `a { b: ${l.join(" ")}; }\n`],
  ])("%s, %s", (lang, _, write) => {
    const text = write(items);
    // (a statement has its `;`)
    const named = (n: string): string =>
      text.includes(`${n};`) && text.startsWith("if") ? `${n};` : n;
    for (const chosen of choices)
      for (let gap = 0; gap <= items.length; gap++) {
        const p = program(lang, text);
        const where = gap
          ? `after ${named(items[gap - 1])}`
          : `before ${named(items[0])}`;
        const said = `${chosen.join(" ")} ${where}`;
        const stay = (l: string[]): string[] =>
          l.filter((n) => !chosen.includes(n));
        const want = write([
          ...stay(items.slice(0, gap)),
          ...chosen,
          ...stay(items.slice(gap)),
        ]);
        const plan = p.move(chosen.map(named), where, true);
        const got = plan ? apply(text, plan) : text;
        expect([said, got]).toEqual([said, want]);
        if (!plan) continue;
        const after = apply(text, plan);
        for (const { node, at } of plan.moved)
          expect(after.slice(at)).toMatch(new RegExp(`^${p.textOf(node)}`));
      }
  });

  test("with a comment that goes with one of them", () => {
    const text = "f(\n  a, // of a\n  b,\n  c\n);\n";
    expect(moved("javascript", text, ["a", "c"], "after b")).toContain(
      "// of a"
    );
    expect(moved("javascript", text, ["a", "c"], "after b")).toMatch(
      /b,[^]*a[^]*c/
    );
  });

  test("the whole list, and a block from elsewhere, into its middle: there is nothing to put them beside", () => {
    const p = program("scheme", "(f 1 2)\n(g 3)");
    expect(() => p.move(["1", "2", "3"], "after 1")).toThrow(
      "cannot move a block there"
    );
  });
});

describe("no plan", () => {
  test("where it is", () => {
    const p = program("scheme", "(f 1 2)");
    expect(p.move("1", "before 1")).toBeNull();
    expect(p.move("1", "after 1")).toBeNull();
    for (const where of ["before 1", "after 1", "after 2"])
      expect(p.move(["1", "2"], where)).toBeNull();
  });

  test.each([
    ["(f 1)", "after 1", "a block cannot go inside itself"],
    ["(f 1)", "into 1", "a block cannot go inside itself"],
    ["1", "into 1", "a block cannot go inside itself"],
    [["1", "2"], "into 3", "a hole takes one block"],
    ["(g 2 3)", 2, "not between blocks"],
  ])("%j %s: %s", (what, where, why) => {
    const p = program("scheme", "(f 1)\n(g 2 3)");
    expect(() => p.move(what, where)).toThrow(why);
  });
});
