/** @jest-environment jsdom */
/* `x = y = 5`: a list of what is set, with a `=` after each, and one value. */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { make, all, text } from "../../cm6-blocks/spec/helpers";
import { pythonEs, pythonTable } from "../src";

type Editor = ReturnType<typeof make>;
const block = (ed: Editor, source: string) => {
  const n = all(ed).find((x) => text(ed).slice(x.from, x.to) === source);
  if (!n) throw new Error(`no block ${source}`);
  return n;
};
const targets = (ed: Editor) =>
  ed.roots()[0].slots.find((s) => s.name === "targets")!;
const items = (ed: Editor, name: string) =>
  ed
    .roots()[0]
    .slots.find((s) => s.name === name)
    ?.nodes.map((n) => text(ed).slice(n.from, n.to));

test.each<[string, string[], string[]]>([
  ["x = y = 5\n", ["x", "y"], ["5"]],
  ["x = y = z = 1, 2\n", ["x", "y", "z"], ["1", "2"]],
  ["a, b = c = d\n", ["a, b", "c"], ["d"]],
  ["a = b, c = d\n", ["a", "b, c"], ["d"]],
  ["a.b = c[0] = d == e\n", ["a.b", "c[0]"], ["d == e"]],
  ["*a, b = c = d\n", ["*a, b", "c"], ["d"]],
])("%s", (source, set, value) => {
  const ed = make("python", source);
  expect(items(ed, "targets")).toEqual(set);
  expect(items(ed, "value")).toEqual(value);
  expect(checkBlockEditor(ed)).toEqual([]);
});

test("one `=`, or a type, is no chain", () => {
  for (const source of ["x = 5\n", "a, b = 5\n", "x: int = 5\n", "x += 5\n"])
    expect(targets(make("python", source))).toBeUndefined();
});

/** every choice of `of` */
const choices = <T>(of: T[]): T[][] =>
  of.reduce<T[][]>((all, x) => [...all, ...all.map((c) => [...c, x])], [[]]);

test("any of the targets, taken out, goes with its `=`", () => {
  for (const names of [
    ["a", "b"],
    ["a", "b", "c"],
    ["a, b", "c", "d.e", "f"],
  ])
    for (const gone of choices(names).filter((c) => c.length)) {
      const source = `${names.join(" = ")} = 5\n`;
      const ed = make("python", source);
      ed.removeNodes(gone.map((name) => block(ed, name)));
      const left = names.filter((name) => !gone.includes(name));
      // (something has to be set: the last one leaves a blank)
      expect(text(ed)).toBe(`${left.join(" = ") || "___"} = 5\n`);
      expect(checkBlockEditor(ed)).toEqual([]);
      undo(ed.view);
      expect(text(ed)).toBe(source);
    }
});

test.each([
  ["x = y = 5\n", "5", "x = y\n"],
  ["a, b = c = 5\n", "a", "b = c = 5\n"],
  ["a, b = c = 5\n", "b", "a = c = 5\n"],
  ["x = y = 1, 2\n", "1", "x = y = 2\n"],
  ["a = b = 5  # note\n", "b", "a = 5  # note\n"],
])("%s without %s", (source, what, want) => {
  const ed = make("python", source);
  ed.removeNode(block(ed, what));
  expect(text(ed)).toBe(want);
  expect(checkBlockEditor(ed)).toEqual([]);
});

test("both parts of `a, b` taken out leave one blank", () => {
  const ed = make("python", "a, b = c = 5\n");
  ed.removeNodes([block(ed, "a"), block(ed, "b")]);
  expect(text(ed)).toBe("___ = c = 5\n");
});

test("a block goes in with a `=`, at any place", () => {
  const want = ["z = x = y = 5\n", "x = z = y = 5\n", "x = y = z = 5\n"];
  want.forEach((after, index) => {
    const ed = make("python", "x = y = 5\n");
    ed.insertText(targets(ed), index, "z");
    expect(text(ed)).toBe(after);
    expect(items(ed, "targets")).toHaveLength(3);
    expect(checkBlockEditor(ed)).toEqual([]);
  });
});

test("a target moves among the others, and out of them", () => {
  const ed = make("python", "a = b = c = 5\nf(1)\n");
  ed.moveNode(block(ed, "a"), { slot: targets(ed), index: 3 });
  expect(text(ed)).toBe("b = c = a = 5\nf(1)\n");
  ed.moveNode(block(ed, "c"), { slot: block(ed, "1").slot!, index: 0 });
  expect(text(ed)).toBe("b = a = 5\nf(c, 1)\n");
  expect(checkBlockEditor(ed)).toEqual([]);
});

test("is drawn with a `=` between two targets, and said", () => {
  const source = "x = y = 5\n";
  const en = make("python", source);
  const said = (ed: Editor) =>
    ed.view.dom
      .querySelector(`[data-id="${ed.roots()[0].id}"]`)
      ?.getAttribute("aria-label");
  expect(said(en)).toBe("set x and y to 5");
  const es = make("python", source, {
    table: withLocales(pythonTable, { es: pythonEs }, "es"),
  });
  expect(said(es)).toBe("asignar 5 a x y y");
});
