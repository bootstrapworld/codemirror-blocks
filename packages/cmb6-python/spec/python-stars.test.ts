/** @jest-environment jsdom */
/* `*args` and `**options` are ONE block each, the sign with what it goes with, wherever Python takes them; and what a `def` returns is a block. */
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
const slot = (ed: Editor, kind: string, name: string) =>
  all(ed)
    .find((n) => n.kind === kind)!
    .slots.find((s) => s.name === name)!;
const items = (ed: Editor, kind: string, name: string) =>
  slot(ed, kind, name).nodes.map((n) => text(ed).slice(n.from, n.to));
const says = (ed: Editor, source: string) =>
  ed.view.dom
    .querySelector(`[data-id="${block(ed, source).id}"]`)
    ?.getAttribute("aria-label");

describe("a star and what it goes with", () => {
  test.each<[string, string, string, string[]]>([
    [
      "def f(a, *args, b=1, **kw): pass\n",
      "function",
      "params",
      ["a", "*args", "b=1", "**kw"],
    ],
    ["f(*xs, 1, **d)\n", "call", "args", ["*xs", "1", "**d"]],
    ["f(*(a), *g(x))\n", "call", "args", ["*(a)", "*g(x)"]],
    ["[*a, b]\n", "array", "elements", ["*a", "b"]],
    ["{**d, 'a': 1}\n", "dict", "items", ["**d", "'a': 1"]],
    ["a, *b = c\n", "assign", "target", ["a", "*b"]],
    ["for a, *b in c: pass\n", "for", "var", ["a", "*b"]],
    ["f = lambda *a, **k: a\n", "lambda", "params", ["*a", "**k"]],
    // a sign with no block after it is none
    ["def f(a, *, b): pass\n", "function", "params", ["a", "b"]],
    ["def f(a, *, # c\n  b): pass\n", "function", "params", ["a", "# c", "b"]],
  ])("%s", (source, kind, name, want) => {
    const ed = make("python", source);
    expect(items(ed, kind, name)).toEqual(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("a sign that is not a sign: multiplication and powers are as they were", () => {
    const ed = make("python", "a * b ** c\n");
    expect(all(ed).some((n) => n.kind === "spread")).toBe(false);
  });

  test.each([
    ["def f(*args, b): pass\n", "*args", "def f(b): pass\n"],
    ["def f(a, **kw): pass\n", "**kw", "def f(a): pass\n"],
    ["def f(*args): pass\n", "*args", "def f(): pass\n"],
    ["def f(*args, b): pass\n", "args", "def f(*___, b): pass\n"],
    ["{**d, 'a': 1}\n", "**d", "{'a': 1}\n"],
    ["{'a': 1, **d}\n", "**d", "{'a': 1}\n"],
  ])("%s without %s", (source, what, want) => {
    const ed = make("python", source);
    ed.removeNode(block(ed, what));
    expect(text(ed)).toBe(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("moves with its sign, inside its list and to another", () => {
    const ed = make("python", "f(1, *xs, 2)\ng(3)\n");
    ed.moveNode(block(ed, "*xs"), { slot: slot(ed, "call", "args"), index: 0 });
    expect(text(ed)).toBe("f(*xs, 1, 2)\ng(3)\n");
    ed.moveNode(block(ed, "*xs"), { slot: block(ed, "3").slot!, index: 1 });
    expect(text(ed)).toBe("f(1, 2)\ng(3, *xs)\n");
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("is said, in English and in Spanish", () => {
    const source = "def f(*args, **kw): pass\n";
    const en = make("python", source);
    expect(says(en, "*args")).toBe("star args");
    expect(says(en, "**kw")).toBe("double star kw");
    const es = make("python", source, {
      table: withLocales(pythonTable, { es: pythonEs }, "es"),
    });
    expect(says(es, "*args")).toBe("asterisco args");
    expect(says(es, "**kw")).toBe("dos asteriscos kw");
  });
});

describe("what a function returns", () => {
  test("is a block of the function, drawn and said", () => {
    const ed = make("python", "def f(a) -> list[int]:\n    return a\n");
    expect(items(ed, "function", "returns")).toEqual(["list[int]"]);
    expect(items(ed, "function", "params")).toEqual(["a"]);
    expect(
      ed.view.dom.querySelector(".blocks-function")!.textContent
    ).toContain("->");
    expect(says(ed, text(ed))).toBe(
      "function f with 1 parameter, returns list[int]"
    );
    expect(checkBlockEditor(ed)).toEqual([]);
  });
  test("a function with none has no place for one", () => {
    const ed = make("python", "def f(a):\n    return a\n");
    expect(all(ed)[0].slots.map((s) => s.name)).toEqual([
      "name",
      "params",
      "body",
    ]);
    expect(says(ed, text(ed))).toBe("function f with 1 parameter");
  });
  test.each([
    ["def f() -> int: pass\n", "int", "def f(): pass\n"],
    [
      "async def f(a) -> list[int]:\n    pass\n",
      "list[int]",
      "async def f(a):\n    pass\n",
    ],
  ])("%s without %s", (source, what, want) => {
    const ed = make("python", source);
    ed.removeNode(block(ed, what));
    expect(text(ed)).toBe(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });
  test("can be put in another's place", () => {
    const ed = make("python", "def f() -> int: pass\n");
    ed.replaceText(block(ed, "int"), "str");
    expect(text(ed)).toBe("def f() -> str: pass\n");
  });
});

describe("a part that has to be there leaves a blank", () => {
  test.each([
    ["x = 5\n", "x", "___ = 5\n"],
    ["for x in y: pass\n", "x", "for ___ in y: pass\n"],
    ["import os\n", "os", "import ___\n"],
    ["from os import path\n", "path", "from os import ___\n"],
    ["del x\n", "x", "del ___\n"],
    ["assert x\n", "x", "assert ___\n"],
    ["global x\n", "x", "global ___\n"],
    ["with x: pass\n", "x", "with ___: pass\n"],
  ])("%s without %s", (source, what, want) => {
    const ed = make("python", source);
    ed.removeNode(block(ed, what));
    expect(text(ed)).toBe(want);
    expect(checkBlockEditor(ed)).toEqual([]);
  });
  test("but one of several targets goes with its comma", () => {
    const ed = make("python", "a, b = 5\n");
    ed.removeNode(block(ed, "a"));
    expect(text(ed)).toBe("b = 5\n");
  });
});

test("a default parameter with a type says its type", () => {
  const ed = make("python", "def f(a: int = 5, b=6): pass\n");
  expect(says(ed, "a: int = 5")).toBe("a, of type int, equals 5");
  expect(says(ed, "b=6")).toBe("b equals 6");
});
