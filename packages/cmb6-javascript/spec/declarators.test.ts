/** @jest-environment jsdom */
/* `let x = 1, y = 2`: each variable after the first is a block of its own, with its name and its value. */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { make, all, text } from "../../cm6-blocks/spec/helpers";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { javascriptEs, javascriptTable } from "../src";

type Editor = ReturnType<typeof make>;
const block = (ed: Editor, source: string) => {
  const n = all(ed).find((x) => text(ed).slice(x.from, x.to) === source);
  if (!n) throw new Error(`no block ${source}`);
  return n;
};
const declaration = (ed: Editor): BNode =>
  all(ed).find((n) => n.kind === "declare")!;
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;
const parts = (ed: Editor, n: BNode): string[] =>
  ["name", "value"].map((s) =>
    slot(n, s)
      .nodes.map((c) => text(ed).slice(c.from, c.to))
      .join()
  );

test.each<[string, string[][]]>([
  ["let x = 1;", [["x", "1"]]],
  [
    "let x = 1, y = 2;",
    [
      ["x", "1"],
      ["y", "2"],
    ],
  ],
  [
    "let x, y;",
    [
      ["x", ""],
      ["y", ""],
    ],
  ],
  [
    "let x, y = 2, z;",
    [
      ["x", ""],
      ["y", "2"],
      ["z", ""],
    ],
  ],
  [
    "const { a } = b, [c] = d;",
    [
      ["{ a }", "b"],
      ["[c]", "d"],
    ],
  ],
  [
    "for (let i = 0, n = 5; i < n; i++) {}",
    [
      ["i", "0"],
      ["n", "5"],
    ],
  ],
])("%s", (source, want) => {
  const ed = make("javascript", source);
  const first = declaration(ed);
  expect(
    [first, ...slot(first, "rest").nodes].map((n) => parts(ed, n))
  ).toEqual(want);
  expect(checkBlockEditor(ed)).toEqual([]);
});

/** every choice of `of` */
const choices = <T>(of: T[]): T[][] =>
  of.reduce<T[][]>((all, x) => [...all, ...all.map((c) => [...c, x])], [[]]);

test("any of the variables after the first, taken out, goes with its comma", () => {
  const rest = ["b = 2", "c", "[d] = e"];
  for (const by of [", ", ",\n    ", "\n  , "])
    for (const gone of choices(rest).filter((c) => c.length)) {
      const source = `let ${["a = 1", ...rest].join(by)};\n`;
      const ed = make("javascript", source);
      const list = slot(declaration(ed), "rest").nodes;
      ed.removeNodes(gone.map((v) => list[rest.indexOf(v)]));
      const left = ["a = 1", ...rest.filter((v) => !gone.includes(v))];
      expect(text(ed)).toBe(`let ${left.join(by)};\n`);
      expect(checkBlockEditor(ed)).toEqual([]);
      undo(ed.view);
      expect(text(ed)).toBe(source);
    }
});

test.each([
  ["let x = 1, y = 2;", "y", "let x = 1, ___ = 2;"],
  ["let x = 1, y = 2;", "2", "let x = 1, y = ___;"],
  ["let x = 1, y = 2;", "1", "let x = ___, y = 2;"],
  ["let x = 1, y = (2, 3);", "y = (2, 3)", "let x = 1;"],
  ["let x = 1, y = (2), z = (3);", "y = (2)", "let x = 1, z = (3);"],
  ["let x = 1, // one\n    y = 2;\n", "y = 2", "let x = 1 // one\n    ;\n"],
  ["let x = 1, /* one */ y = 2;\n", "y = 2", "let x = 1 /* one */;\n"],
  [
    "let x = 1, // one\n    y = 2, // two\n    z = 3;\n",
    "y = 2",
    "let x = 1, // one\n    // two\n    z = 3;\n",
  ],
  [
    "let x = 1, // one\n    y = 2, // two\n    z = 3;\n",
    "z = 3",
    "let x = 1, // one\n    y = 2 // two\n    ;\n",
  ],
])("%j without %s", (source, what, want) => {
  const ed = make("javascript", source);
  ed.removeNode(block(ed, what));
  expect(text(ed)).toBe(want);
  expect(all(ed).some((n) => n.kind === "error")).toBe(false);
  expect(checkBlockEditor(ed)).toEqual([]);
});

test("a comment between two of them is a block of the list", () => {
  const ed = make("javascript", "let x, y, // two\n    z;\n");
  expect(slot(declaration(ed), "rest").nodes.map((n) => n.kind)).toEqual([
    "declarator",
    "comment",
    "declarator",
  ]);
});

test("one goes in with a comma, moves among the others, and gets its value", () => {
  const ed = make("javascript", "let x = 1, y = 2;");
  ed.insertText(slot(declaration(ed), "rest"), 1, "z");
  expect(text(ed)).toBe("let x = 1, y = 2, z;");
  ed.moveNode(slot(declaration(ed), "rest").nodes[1], {
    slot: slot(declaration(ed), "rest"),
    index: 0,
  });
  expect(text(ed)).toBe("let x = 1, z, y = 2;");
  ed.replaceText(
    slot(slot(declaration(ed), "rest").nodes[0], "value").nodes[0],
    "3"
  );
  expect(text(ed)).toBe("let x = 1, z = 3, y = 2;");
  expect(checkBlockEditor(ed)).toEqual([]);
});

test("is said with every variable, in English and in Spanish", () => {
  const said = (ed: Editor) =>
    ed.view.dom
      .querySelector(`[data-id="${declaration(ed).id}"]`)
      ?.getAttribute("aria-label");
  const source = "let x = 1, y = 2, z = 3;";
  expect(said(make("javascript", source))).toBe(
    "declare x as 1, y as 2, z as 3"
  );
  const es = make("javascript", source, {
    table: withLocales(javascriptTable, { es: javascriptEs }, "es"),
  });
  expect(said(es)).toBe("declarar x como 1, y como 2, z como 3");
});
