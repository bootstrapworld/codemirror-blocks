/** @jest-environment jsdom */
/*
 * A comment that is all there is in a list (`[/* c *\/]`): there is no block in the list for it to go with, so it is the comment of the list's own
 * block, which shows, speaks and edits it. (That no comment is hidden, in any gap: comments-shown.test.ts.)
 */
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import type { BNode, Slot } from "../src/model/types";
import { all, key, make, text } from "./helpers";

/** the block with the comment */
const holder = (ed: EditorInternals): BNode => {
  const [n, ...more] = all(ed).filter(
    (x) => x.kind !== "comment" && ed.commentsOf(x).length
  );
  expect(more).toEqual([]);
  return n;
};
const popup = (ed: EditorInternals) =>
  ed.renderer.element(holder(ed)).querySelector(":scope > .blocks-comment");
const label = (ed: EditorInternals) =>
  ed.renderer.element(holder(ed)).getAttribute("aria-label");
const listOf = (n: BNode): Slot => n.slots.find((s) => s.kind === "list")!;

/** `do_` is done to the program, and undone again: the text in between, with the editor in order at each step */
function after(
  lang: string,
  source: string,
  do_: (ed: EditorInternals, n: BNode) => void
): string {
  const ed = make(lang, source);
  do_(ed, holder(ed));
  const now = text(ed);
  expect(checkBlockEditor(ed)).toEqual([]);
  undo(ed.view);
  expect(text(ed)).toBe(source);
  expect(checkBlockEditor(ed)).toEqual([]);
  expect(ed.commentsOf(holder(ed)).length).toBeGreaterThan(0);
  ed.destroy();
  return now;
}

/** a program with `$` for the comment in an empty list, the kind of the list's block, and what goes into the list */
const PROGRAMS: [string, string, string, string][] = [
  ["javascript", "x = [$];\n", "array", "y"],
  ["javascript", "x = {$};\n", "object", "a: 1"],
  ["scheme", "#($)\n", "vector", "y"],
  ["wescheme", "(lambda ($) 1)\n", "params", "y"],
  ["rust", "struct S {$}\n", "item-list", "a: i32"],
  ["java", "class A { int[] x = {$}; }\n", "array", "y"],
  ["go", "package a\ntype S struct {$}\n", "item-list", "x int"],
  ["cpp", "enum E {$};\n", "enum-values", "Y"],
  ["csharp", "class A { int[] x = {$}; }\n", "array", "y"],
  ["lua", "x = {$}\n", "table", "y"],
];
const SIGNS: Record<string, [string, string]> = {
  scheme: ["#|", "|#"],
  wescheme: ["#|", "|#"],
  lua: ["--[[", "]]"],
};

describe.each(PROGRAMS)("%s, %j", (lang, program, kind, item) => {
  const [open, close] = SIGNS[lang] ?? ["/*", "*/"];
  const note = (words: string): string => `${open} ${words} ${close}`;
  const source = program.replace("$", note("why"));

  test("the list's block shows and speaks it", () => {
    const ed = make(lang, source);
    expect(holder(ed).kind).toBe(kind);
    expect(popup(ed)?.textContent).toBe("why");
    expect(label(ed)).toMatch(/, with comment: why$/);
    ed.destroy();
  });

  test("it is edited and emptied", () => {
    const edit = (words: string) =>
      after(lang, source, (ed, n) => ed.setComment(n, words));
    expect(edit("because")).toBe(program.replace("$", note("because")));
    expect(edit("")).toBe(program.replace("$", ""));
  });

  test("a copy of the block has it once", () => {
    const ed = make(lang, source);
    const n = holder(ed);
    expect(ed.copyText(n, true)).toBe(source.slice(n.from, n.to));
    ed.destroy();
  });

  test("it goes with the block that is cut", () => {
    const now = after(lang, source, (ed, n) => ed.removeNodes([n], true));
    expect(now).not.toContain("why");
  });

  test("a block that is put into the list goes after it", () => {
    const now = after(lang, source, (ed, n) =>
      ed.insertText(listOf(n), 0, item)
    );
    expect(now).toBe(program.replace("$", `${note("why")} ${item}`));
  });
});

describe("on a line of its own", () => {
  const JS = "x = [\n  // why\n];\n";
  const PY = "x = [\n    # why\n]\n";

  test("emptied, its line goes", () => {
    const empty = (ed: EditorInternals, n: BNode) => ed.setComment(n, "");
    expect(after("javascript", JS, empty)).toBe("x = [\n];\n");
    expect(after("python", PY, empty)).toBe("x = [\n]\n");
    expect(after("python", "x = [ # why\n]\n", empty)).toBe("x = [ ]\n");
  });

  test("a block that is put into the list has a line of its own too", () => {
    const insert = (ed: EditorInternals, n: BNode) =>
      ed.insertText(listOf(n), 0, "y");
    expect(after("javascript", JS, insert)).toBe("x = [\n  // why\n  y\n];\n");
    expect(after("python", PY, insert)).toBe("x = [\n    # why\n    y\n]\n");
  });

  test("two of them are both the block's", () => {
    const ed = make("javascript", "x = [\n  // one\n  // two\n];\n");
    expect(label(ed)).toMatch(/, with 2 comments: one; two$/);
    ed.setComment(holder(ed), "", 0);
    expect(text(ed)).toBe("x = [\n  // two\n];\n");
    expect(label(ed)).toMatch(/, with comment: two$/);
    ed.destroy();
  });
});

test("the comment key opens a box with it, and Enter saves", () => {
  const ed = make("javascript", "x = [/* why */];\n");
  ed.focusNode(holder(ed));
  key(ed.renderer.element(holder(ed)), "}", {
    ctrlKey: true,
    shiftKey: true,
    code: "BracketRight",
  });
  const box = document.querySelector<HTMLInputElement>("input.blocks-edit")!;
  expect(box.value).toBe("why");
  box.value = "because";
  box.dispatchEvent(new Event("input", { bubbles: true }));
  key(box, "Enter");
  expect(text(ed)).toBe("x = [/* because */];\n");
  expect(popup(ed)?.textContent).toBe("because");
  ed.destroy();
});

test("with a block in the list again, the comment is that block's or its own, and the list's block has none", () => {
  const ed = make("javascript", "x = [\n  // why\n];\n");
  const array = holder(ed);
  ed.insertText(listOf(array), 0, "y");
  expect(text(ed)).toBe("x = [\n  // why\n  y\n];\n");
  expect(holder(ed).value).toBe("y");
  const el = ed.renderer.element(all(ed).find((n) => n.kind === "array")!);
  expect(el.getAttribute("aria-label")).not.toContain("why");
  expect(el.querySelector(":scope > .blocks-comment")).toBeNull();
  expect(checkBlockEditor(ed)).toEqual([]);
  ed.destroy();
});
