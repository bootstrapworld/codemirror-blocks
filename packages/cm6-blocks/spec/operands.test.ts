/*
 * One side of an operation is deleted, cut or moved away: the blank is left there (`n <= 1` minus `1`: `n <= ___`), so the program still parses.
 * With the operator beside it, nothing is left (`a + b` minus `+ b`: `a`).
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { lezerLanguage } from "../src/language/lezer";
import type { BNode } from "../src/model/types";
import { all, make, text as textOf } from "./helpers";
import { LANGUAGES } from "./languages";

const parses = (id: string, t: string): boolean => {
  const L = LANGUAGES.find((l) => l.id === id)!;
  let ok = true;
  const parser = L.parser as Parameters<typeof lezerLanguage>[0];
  parser.parse(t).iterate({
    enter: (n) => void (ok &&= !n.type.isError && !L.table.damaged?.(n)),
  });
  return ok;
};

/** language, program, the blocks that are deleted together, what is left */
const CASES: [string, string, string[], string][] = [
  ["javascript", "n <= 1;\n", ["1"], "n <= ___;\n"],
  ["javascript", "n <= 1;\n", ["n"], "___ <= 1;\n"],
  ["javascript", "a in b;\n", ["b"], "a in ___;\n"],
  ["javascript", "a + (b);\n", ["b"], "a + (___);\n"],
  ["javascript", "a + b * c;\n", ["b * c"], "a + ___;\n"],
  ["javascript", "a + b;\n", ["+", "b"], "a;\n"],
  ["javascript", "a + b;\n", ["a", "+"], "b;\n"],
  ["javascript", "a + b;\n", ["a", "b"], "___ + ___;\n"],
  ["javascript", "a + b;\n", ["a", "+", "b"], "___;\n"],
  ["javascript", "a + /* c */ b;\n", ["b"], "a + /* c */ ___;\n"],
  ["python", "x = a not in b\n", ["b"], "x = a not in ___\n"],
  ["python", "x = 1 if c else 2\n", ["1"], "x = ___ if c else 2\n"],
  ["python", "x = 1 if c else 2\n", ["c"], "x = 1 if ___ else 2\n"],
  ["python", "x = 1 if c else 2\n", ["2"], "x = 1 if c else ___\n"],
  ["pyret", "a + b + c\n", ["b"], "a + ... + c\n"],
  ["pyret", "a + b + c\n", ["c"], "a + b + ...\n"],
  ["pyret", "a + b + c\n", ["+", "b"], "a + c\n"],
  ["pyret", "a + b + c\n", ["b", "c"], "a + ... + ...\n"],
  ["lua", "x = a .. b\n", ["b"], "x = a .. ___\n"],
  [
    "java",
    "class A { int a = b > 0; }\n",
    ["0"],
    "class A { int a = b > ___; }\n",
  ],
  [
    "csharp",
    "class A { int a = b ?? c; }\n",
    ["c"],
    "class A { int a = b ?? ___; }\n",
  ],
  [
    "go",
    "package a\n\nvar x = a - b\n",
    ["b"],
    "package a\n\nvar x = a - ___\n",
  ],
  ["cpp", "int a = b - c;\n", ["c"], "int a = b - ___;\n"],
  ["rust", "fn f() { a - b; }\n", ["b"], "fn f() { a - ___; }\n"],
  ["rust", "fn f() { let a = 0..9; }\n", ["9"], "fn f() { let a = 0..; }\n"],
  [
    "css",
    "a { width: calc(1px - 2px); }\n",
    ["1px"],
    "a { width: calc(___ - 2px); }\n",
  ],
  [
    "css",
    "a { width: calc(1px - 2px); }\n",
    ["2px"],
    "a { width: calc(1px - ___); }\n",
  ],
  [
    "sql",
    "SELECT a FROM t WHERE b = 1;\n",
    ["b"],
    "SELECT a FROM t WHERE ___ = 1;\n",
  ],
  [
    "sql",
    "SELECT a FROM t WHERE b = 1;\n",
    ["1"],
    "SELECT a FROM t WHERE b = ___;\n",
  ],
  [
    "sql",
    "SELECT a FROM t WHERE b = 1;\n",
    ["b", "="],
    "SELECT a FROM t WHERE 1;\n",
  ],
  [
    "sql",
    "SELECT a FROM t WHERE b IS NOT NULL;\n",
    ["b"],
    "SELECT a FROM t WHERE ___ IS NOT NULL;\n",
  ],
  [
    "sql",
    "SELECT a FROM t WHERE b IN (3, 4);\n",
    ["(3, 4)"],
    "SELECT a FROM t WHERE b IN (___);\n",
  ],
  ["sql", "SELECT -b FROM t;\n", ["b"], "SELECT -___ FROM t;\n"],
];

type Editor = ReturnType<typeof make>;
/** the blocks with these texts, in the order of the program (a block that is all of a root is not one of them) */
const blocks = (ed: Editor, texts: string[]): BNode[] => {
  const program = textOf(ed);
  return texts.map((t) => {
    const found = all(ed).find(
      (n) =>
        program.slice(n.from, n.to) === t &&
        ed.slotOfNode(n)?.owner.kind !== "program"
    );
    expect(found).toBeDefined();
    return found!;
  });
};

test.each(CASES)("%s: %j minus %j", (lang, program, gone, want) => {
  expect(parses(lang, program)).toBe(true);
  const ed = make(lang, program);
  ed.removeNodes(blocks(ed, gone));
  expect(textOf(ed)).toBe(want);
  expect(parses(lang, want)).toBe(true);
  expect(checkBlockEditor(ed)).toEqual([]);
  undo(ed.view);
  expect(textOf(ed)).toBe(program);
});

test("what is left is a hole, to be filled", () => {
  const ed = make("javascript", "n <= 1;\n");
  ed.removeNodes(blocks(ed, ["1"]));
  expect(ed.isBlank(blocks(ed, ["___"])[0])).toBe(true);
});

test("an operand moved out of its operation leaves the blank", () => {
  const ed = make("javascript", "a + b;\nf();\n");
  const args = all(ed)
    .flatMap((n) => n.slots)
    .find((s) => s.name === "args")!;
  ed.moveNodes(blocks(ed, ["b"]), { slot: args, index: 0 });
  expect(textOf(ed)).toBe("a + ___;\nf(b);\n");
});

/** every operand of every program the demo shows can go, alone */
test.each(LANGUAGES.map((l) => [l.id, l] as const))(
  "%s: no operand of the demo's programs is needed for them to parse",
  (id, L) => {
    const broken: string[] = [];
    for (const program of [L.sample, L.constructs]) {
      if (!parses(id, program)) continue;
      const ed = make(id, program);
      const operands = (): BNode[] =>
        all(ed).filter(
          (n) =>
            ["binary", "conditional", "test"].includes(
              ed.slotOfNode(n)?.owner.kind ?? ""
            ) && !["operator", "keyword", "comment"].includes(n.kind)
        );
      const count = operands().length;
      for (let i = 0; i < count; i++) {
        ed.removeNode(operands()[i]);
        if (!parses(id, textOf(ed))) broken.push(textOf(ed));
        undo(ed.view);
        expect(textOf(ed)).toBe(program);
      }
    }
    expect(broken).toEqual([]);
  }
);
