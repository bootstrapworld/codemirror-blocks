/** @jest-environment jsdom */
/*
 * The user cannot take an operator from between its operands (`a + b` minus `+` is no program): Delete, cut and a drag say why, and nothing
 * changes. With an operand beside it, it goes.
 */
import { undoDepth } from "@codemirror/commands";
import type { BNode } from "../src/model/types";
import { drag } from "./compat/dnd";
import { all, key, make, text as textOf } from "./helpers";

type Editor = ReturnType<typeof make>;
const DELETE = "Cannot delete: an operator stays between its operands";
const MOVE = "Cannot move: an operator stays between its operands";

const find = (ed: Editor, t: string): BNode =>
  all(ed).find((n) => textOf(ed).slice(n.from, n.to) === t)!;
/** the blocks with these texts selected, the last with the focus; its element */
function select(ed: Editor, texts: string[]): Element {
  for (const t of texts) {
    ed.focusNode(find(ed, t));
    key(ed.renderer.element(find(ed, t))!, " ");
  }
  expect(ed.selectedBlocks().length).toBe(texts.length);
  return ed.renderer.element(find(ed, texts[texts.length - 1]))!;
}
function cut(el: Element): string {
  let got = "";
  const e = new Event("cut", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", {
    value: { setData: (_: string, t: string) => (got = t), getData: () => "" },
  });
  el.dispatchEvent(e);
  return got;
}
function unchanged(ed: Editor, program: string, why: string): void {
  expect(textOf(ed)).toBe(program);
  expect(undoDepth(ed.view.state)).toBe(0);
  expect(ed.said[ed.said.length - 1]).toBe(why);
}

const ALONE: [string, string, string][] = [
  ["javascript", "n <= 1;\n", "<="],
  ["python", "x = a and b\n", "and"],
  ["python", "x = a not in b\n", "in"],
  ["python", "x = 1 if c else 2\n", "else"],
  ["pyret", "a + b\n", "+"],
  ["java", "class A { int a = b > 0; }\n", ">"],
  ["csharp", "class A { int a = b ?? c; }\n", "??"],
  ["cpp", "int a = b - c;\n", "-"],
  ["go", "package a\n\nvar x = a - b\n", "-"],
  ["rust", "fn f() { a - b; }\n", "-"],
  ["rust", "fn f() { let a = 0..9; }\n", ".."],
  ["lua", "x = a .. b\n", ".."],
  ["css", "a { width: calc(1px - 2px); }\n", "-"],
  ["sql", "SELECT a FROM t WHERE b = 1;\n", "="],
];
test.each(ALONE)(
  "%s: Delete does not take from %j its %j",
  (lang, program, op) => {
    const ed = make(lang, program);
    key(select(ed, [op]), "Delete");
    unchanged(ed, program, DELETE);
    expect(ed.selectedBlocks().length).toBe(1);
  }
);

test("cut does not either, and leaves the clipboard as it is", () => {
  const ed = make("javascript", "a + b;\n");
  expect(cut(select(ed, ["+"]))).toBe("");
  unchanged(ed, "a + b;\n", DELETE);
});

test("nor a drag to the trash can, or to another place", () => {
  const ed = make("javascript", "a + b;\nf(c);\n");
  const bin = document.createElement("div");
  bin.className = "TrashCan";
  document.body.appendChild(bin);
  const plus = () => ed.renderer.element(find(ed, "+")) as HTMLElement;
  drag(plus()).dropOnto(bin);
  unchanged(ed, "a + b;\nf(c);\n", DELETE);
  drag(plus()).dropOnto(ed.renderer.element(find(ed, "c")) as HTMLElement);
  unchanged(ed, "a + b;\nf(c);\n", MOVE);
  bin.remove();
});

const GOES: [string, string, string[], string][] = [
  ["javascript", "a + b;\n", ["+", "b"], "a;\n"],
  ["javascript", "a + b;\n", ["a", "+"], "b;\n"],
  ["cpp", "int a = b - c;\n", ["-", "c"], "int a = b;\n"],
  ["cpp", "int a = b - c;\n", ["b", "-"], "int a = c;\n"],
  ["python", "x = a not in b\n", ["not"], "x = a in b\n"],
  ["python", "x = a is not b\n", ["not"], "x = a is b\n"],
  ["javascript", "b = !a;\n", ["!"], "b = a;\n"],
  ["rust", "fn f() { let a = 0..; }\n", [".."], "fn f() { let a = 0; }\n"],
];
test.each(GOES)(
  "%s: Delete takes from %j its %j",
  (lang, program, gone, want) => {
    const ed = make(lang, program);
    key(select(ed, gone), "Delete");
    expect(textOf(ed)).toBe(want);
  }
);
