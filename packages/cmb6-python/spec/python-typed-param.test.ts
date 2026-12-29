/** @jest-environment jsdom */
/* A Python parameter with a type, `a: int`, is ONE block with a name and a type; so are `x: int = 5` and `x: int` outside a parameter list. */
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { walk } from "../../cm6-blocks/src/model/doc";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { make } from "../../cm6-blocks/spec/helpers";
import { pythonEs, pythonTable } from "../src";

type Editor = ReturnType<typeof make>;

const BODY = ":\n    pass\n";
const textOf = (ed: Editor) => ed.view.state.doc.toString();
/** the first line of the program */
const head = (ed: Editor) => textOf(ed).split(BODY)[0].trimEnd();
const blocks = (ed: Editor): BNode[] => {
  const out: BNode[] = [];
  ed.roots().forEach((r) => walk(r, (n) => void out.push(n)));
  return out;
};
/** the block written `source` */
const block = (ed: Editor, source: string): BNode => {
  const found = blocks(ed).find(
    (n) => textOf(ed).slice(n.from, n.to) === source
  );
  if (!found) throw new Error(`no block ${source}`);
  return found;
};
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;
const params = (ed: Editor) =>
  slot(
    blocks(ed).find((n) => n.kind === "function")!,
    "params"
  );
/** the text of each block of a list */
const items = (ed: Editor, nodes: BNode[]) =>
  nodes.map((n) => textOf(ed).slice(n.from, n.to));
const says = (ed: Editor, source: string) =>
  ed.view.dom
    .querySelector(`[data-id="${block(ed, source).id}"]`)
    ?.getAttribute("aria-label");

describe("a parameter with a type", () => {
  test("is one block with a name and a type", () => {
    const ed = make(
      "python",
      `def f(a: int, b, c: str = 2, d: list[int])${BODY}`
    );
    expect(items(ed, params(ed).nodes)).toEqual([
      "a: int",
      "b",
      "c: str = 2",
      "d: list[int]",
    ]);
    const a = params(ed).nodes[0];
    expect(a.kind).toBe("parameter");
    expect(items(ed, slot(a, "name").nodes)).toEqual(["a"]);
    expect(items(ed, slot(a, "annotation").nodes)).toEqual(["int"]);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("so is one with a star, and one after a bare `*` or `/`", () => {
    const starred = make("python", `def f(*args: int, **kw: str)${BODY}`);
    expect(items(starred, params(starred).nodes)).toEqual([
      "*args: int",
      "**kw: str",
    ]);
    const bare = make("python", `def f(a, /, b: int, *, c: str)${BODY}`);
    expect(items(bare, params(bare).nodes)).toEqual(["a", "b: int", "c: str"]);
  });

  test("the type a function returns is no parameter", () => {
    const ed = make("python", `def f(a: int) -> str${BODY}`);
    expect(items(ed, params(ed).nodes)).toEqual(["a: int"]);
  });

  test.each([
    ["def f(a: int, b)", "a: int", "def f(b)"],
    ["def f(b, a: int)", "a: int", "def f(b)"],
    ["def f(a: int)", "a: int", "def f()"],
    ["def f(a, *, b: int, c)", "b: int", "def f(a, *, c)"],
    // the colon goes with the type
    ["def f(a: int, b)", "int", "def f(a, b)"],
    ["def f(a: int)", "int", "def f(a)"],
    ["def f(a : int, b)", "int", "def f(a, b)"],
    ["def f(*args: int, b)", "int", "def f(*args, b)"],
    ["def f(**kw: str)", "str", "def f(**kw)"],
    ["def f(a: int, # c\n  b)", "int", "def f(a, # c\n  b)"],
    // a name has to be there
    ["def f(a: int, b)", "a", "def f(___: int, b)"],
  ])("%s without %s is %s", (source, what, want) => {
    const ed = make("python", source + BODY);
    ed.removeNode(block(ed, what));
    expect(head(ed)).toBe(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test.each([
    ["def f(a: int, b, c: str)", "a: int", 3, "def f(b, c: str, a: int)"],
    ["def f(a: int, b, c: str)", "c: str", 0, "def f(c: str, a: int, b)"],
    ["def f(a: int, b, c: str)", "b", 0, "def f(b, a: int, c: str)"],
    ["def f(a: int = 1, b: str)", "b: str", 0, "def f(b: str, a: int = 1)"],
  ])("in %s, %s moves to %i: %s", (source, what, index, want) => {
    const ed = make("python", source + BODY);
    ed.moveNode(block(ed, what), { slot: params(ed), index });
    expect(head(ed)).toBe(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test.each([
    ["def f(a: int, b)", "z", 1, "def f(a: int, z, b)"],
    ["def f(a: int, b)", "z: str", 0, "def f(z: str, a: int, b)"],
    ["def f(a: int)", "z: str = 1", 1, "def f(a: int, z: str = 1)"],
  ])("in %s, %s goes in at %i: %s", (source, what, index, want) => {
    const ed = make("python", source + BODY);
    ed.insertText(params(ed), index, what);
    expect(head(ed)).toBe(want);
    expect(items(ed, params(ed).nodes)[index]).toBe(what);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("its type can be replaced, and typing a default makes it a default parameter", () => {
    const ed = make("python", `def f(a: int, b)${BODY}`);
    ed.replaceText(block(ed, "int"), "list[str]");
    expect(head(ed)).toBe("def f(a: list[str], b)");
    const { to } = block(ed, "a: list[str]");
    ed.view.dispatch({ changes: { from: to, insert: " = 1" } });
    expect(items(ed, params(ed).nodes)).toEqual(["a: list[str] = 1", "b"]);
    expect(params(ed).nodes[0].kind).toBe("assign");
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("a screen reader hears it as one parameter of the function", () => {
    const ed = make("python", `def f(a: int, b)${BODY}`);
    expect(says(ed, "a: int")).toBe("parameter a, of type int");
    const el = ed.view.dom.querySelector(
      `[data-id="${block(ed, "a: int").id}"]`
    )!;
    // (counted with the other blocks in the function: its name is the first)
    const all = ed.roots()[0].slots.flatMap((s) => s.nodes);
    expect(el.getAttribute("aria-posinset")).toBe("2");
    expect(el.getAttribute("aria-setsize")).toBe(String(all.length));
    expect(ed.roots()[0] && says(ed, textOf(ed))).toMatch(
      /^function f with 2 parameters/
    );
  });

  test.each([
    ["def f(a: )", ["a", ""]],
    ["def f(a: , b)", ["a", "", "b"]],
    ["def f(a: int = )", ["a", "int", ""]],
    ["def f(a = , b)", ["a", "", "b"]],
  ])("half typed, %s has what is missing in it once", (source, want) => {
    const ed = make("python", source + BODY);
    expect(items(ed, params(ed).nodes)).toEqual(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });
});

describe("a variable with a type", () => {
  test("the type is a part of its own, with a value and without", () => {
    const ed = make("python", "x: int = 5\ny: str\nz = 5\n");
    const [x, y, z] = ed.roots();
    expect(x.kind).toBe("assign");
    expect(x.slots.map((s) => items(ed, s.nodes))).toEqual([
      ["x"],
      ["int"],
      ["5"],
    ]);
    expect(y.kind).toBe("declare");
    expect(y.slots.map((s) => items(ed, s.nodes))).toEqual([["y"], ["str"]]);
    // (a plain assignment has no empty place for a type)
    expect(z.slots.map((s) => s.name)).toEqual(["target", "value"]);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test.each([
    ["x: int = 5", "int", "x = 5"],
    ["x: int = 5", "5", "x: int"],
    ["x: int = 5", "x", "___: int = 5"],
    ["x: int", "int", "x"],
    ["x: int", "x", "___: int"],
    ["a.b: int = 5", "int", "a.b = 5"],
  ])("%s without %s is %s", (source, what, want) => {
    const ed = make("python", source + "\n");
    ed.removeNode(block(ed, what));
    expect(head(ed)).toBe(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("a screen reader hears the type", () => {
    const ed = make("python", "x: int = 5\ny: str\n");
    expect(says(ed, "x: int = 5")).toBe("set x, of type int, to 5");
    expect(says(ed, "y: str")).toBe("declare y, of type str");
  });
});

test("the same in Spanish", () => {
  const ed = make("python", `def f(a: int)${BODY}x: int = 5\ny: str\n`, {
    table: withLocales(pythonTable, { es: pythonEs }),
    locale: "es",
  });
  expect(says(ed, "a: int")).toBe("parámetro a, de tipo int");
  expect(says(ed, "x: int = 5")).toBe("asignar 5 a x, de tipo int");
  expect(says(ed, "y: str")).toBe("declarar y, de tipo str");
});
