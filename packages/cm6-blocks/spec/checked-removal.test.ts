/** @jest-environment jsdom */
/*
 * A delete that the table's rules get wrong (what they leave does not parse) is done another way, or refused (model/checked-removal.ts). The
 * programs here are places that no rule covers: where one is added, the test needs another place. Every place: shown-programs.test.ts. A move is
 * asked about in the same way, but only made or refused.
 */
import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { javascriptEs } from "@bootstrapworld/cmb6-javascript";
import { spanishEditor, withLocales } from "../src";
import type { InternalOptions } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";
import { drag } from "./compat/dnd";
import { all, key, make, OPTS, text as textOf } from "./helpers";

type Editor = ReturnType<typeof make>;
const REFUSED = "That would leave text that does not parse";

/** the blocks with these texts, in the order of the text */
const find = (ed: Editor, texts: string[]): BNode[] =>
  texts.map((t) => {
    const n = all(ed).find((b) => textOf(ed).slice(b.from, b.to) === t);
    if (!n) throw new Error(`no block ${t}`);
    return n;
  });
function select(ed: Editor, texts: string[]): HTMLElement {
  for (const t of texts) {
    ed.focusNode(find(ed, [t])[0]);
    key(ed.renderer.element(find(ed, [t])[0])!, " ");
  }
  return ed.renderer.element(find(ed, texts.slice(-1))[0]) as HTMLElement;
}
/** an editor that writes down its sounds */
function listening(lang: string, program: string, more = {}) {
  const heard: string[] = [];
  const playSound = (_: string, event: string) => heard.push(event);
  const ed = make(lang, program, {
    ...more,
    playSound,
  } as Partial<InternalOptions>);
  return { ed, heard };
}

const REPAIRED: [string, string, string, string[], string][] = [
  // (a sign that separates goes with the block, before it or after it)
  ["python", "the first of a line", "a; b\n", ["a"], "b\n"],
  ["pyret", "the first of a tuple", "{1; 2; 3}", ["1"], "{2; 3}"],
  ["pyret", "both", "{1; 2; 3}", ["1", "2"], "{3}"],
  [
    "go",
    "one in the middle",
    "package a\n\nconst ( A = 1; B; C )\n",
    ["B"],
    "package a\n\nconst ( A = 1; C )\n",
  ],
  [
    "go",
    "all, with what is between them",
    "package a\n\ntype ( A int; B string )\n",
    ["A int", "B string"],
    "package a\n\ntype (  )\n",
  ],
  // (a word between two blocks is no separator: it belongs to what comes after it)
  [
    "python",
    "what is before a word",
    "raise A from b\n",
    ["A"],
    "raise ___ from b\n",
  ],
  ["python", "what is after it", "raise A from b\n", ["b"], "raise A\n"],
  // (without the `y`, the 0 would be the value of `x`)
  ["cpp", "a name with a value", "int x, y = 0;\n", ["y"], "int x, ___ = 0;\n"],
  [
    "python",
    "what has a name",
    "with a as b:\n    c\n",
    ["a"],
    "with ___ as b:\n    c\n",
  ],
  [
    "javascript",
    "a statement before an else",
    "if (a) b(); else c();\n",
    ["b();"],
    "if (a) ___; else c();\n",
  ],
];
test.each(REPAIRED)(
  "%s: %s: %j without %j",
  (lang, _, program, texts, want) => {
    const ed = make(lang, program);
    ed.removeNodes(find(ed, texts));
    expect(textOf(ed)).toBe(want);
    expect(ed.errorCount(ed.view.state)).toBe(0);
    expect(undoDepth(ed.view.state)).toBe(1);
    undo(ed.view);
    expect(textOf(ed)).toBe(program);
    redo(ed.view);
    expect(textOf(ed)).toBe(want);
  }
);

test("blocks of two lists: only the one that the rules get wrong is done another way", () => {
  const program = "f(1, 2)\nraise A from b\n";
  const ed = make("python", program);
  ed.removeNodes(find(ed, ["2", "A"]));
  expect(textOf(ed)).toBe("f(1)\nraise ___ from b\n");
  expect(undoDepth(ed.view.state)).toBe(1);
});

// (the sign before the value cannot go without the comment, so a hole takes the place of the value)
test.each([
  ["rust", "const X: i32 // why\n = 1;\n", "1"],
  ["cpp", "int a[3] // why\n = b;\n", "b"],
  ["java", "class A { void f() { if (a) b(); // why\n else c(); } }\n", "c();"],
])("%s: a comment is not taken along with a sign", (lang, program, gone) => {
  const ed = make(lang, program);
  ed.removeNodes(find(ed, [gone]));
  expect(textOf(ed)).toContain("// why\n");
  expect(ed.errorCount(ed.view.state)).toBe(0);
  expect(undoDepth(ed.view.state)).toBe(1);
});

test("a hole that is left beeps, a sign that goes does not", () => {
  const { ed, heard } = listening("python", "raise A from b\n");
  ed.removeNodes(find(ed, ["b"]));
  expect(heard).toEqual([]);
  undo(ed.view);
  ed.removeNodes(find(ed, ["A"]));
  expect(heard).toEqual(["left-blank"]);
});

describe("refused", () => {
  const PROGRAM = 'export { a } from "b";\nf(c);\n';
  /** nothing changed, nothing to undo or redo, and only the reason is said */
  function refused(ed: Editor, said: string[], before: number): void {
    expect(textOf(ed)).toBe(PROGRAM);
    expect(undoDepth(ed.view.state)).toBe(before);
    expect(redoDepth(ed.view.state)).toBe(0);
    expect(ed.said.slice(-said.length)).toEqual(said);
  }

  test("Delete: the block stays selected", () => {
    const { ed, heard } = listening("javascript", PROGRAM);
    const el = select(ed, ["{ a }"]);
    const said = ed.said.length;
    key(el, "Delete");
    refused(ed, [REFUSED], 0);
    expect(ed.said.length).toBe(said + 1);
    expect(heard).toEqual(["delete-nothing"]);
    expect(ed.selectedBlocks()).toEqual(find(ed, ["{ a }"]));
  });

  test("cut: the clipboard stays as it is", () => {
    const { ed, heard } = listening("javascript", PROGRAM);
    const el = select(ed, ["{ a }"]);
    const setData = jest.fn();
    const e = new Event("cut", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { setData } });
    el.dispatchEvent(e);
    refused(ed, [REFUSED], 0);
    expect(setData).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
    expect(heard).toEqual(["cut-nothing"]);
  });

  test("a drop on the trash can", () => {
    const { ed, heard } = listening("javascript", PROGRAM);
    const bin = document.createElement("div");
    bin.className = "TrashCan";
    document.body.appendChild(bin);
    drag(ed.renderer.element(find(ed, ["{ a }"])[0]) as HTMLElement).dropOnto(
      bin
    );
    bin.remove();
    refused(ed, [REFUSED], 0);
    expect(heard).toEqual(["drop-refused"]);
  });

  test("removeNode, and one of several blocks; the edits before it can be undone", () => {
    const { ed, heard } = listening("javascript", PROGRAM);
    ed.removeNode(find(ed, ["{ a }"])[0]);
    refused(ed, [REFUSED], 0);
    ed.removeNodes(find(ed, ["{ a }", "c"]));
    refused(ed, [REFUSED, REFUSED], 0);
    expect(heard).toEqual(["delete-nothing", "delete-nothing"]);
    ed.removeNodes(find(ed, ["c"]));
    undo(ed.view);
    expect(textOf(ed)).toBe(PROGRAM);
    // (what was undone can still be done again: a refused delete is no edit)
    ed.removeNode(find(ed, ["{ a }"])[0]);
    expect(redoDepth(ed.view.state)).toBe(1);
    redo(ed.view);
    expect(textOf(ed)).toBe('export { a } from "b";\nf();\n');
  });

  test("in Spanish", () => {
    const table = withLocales(OPTS.javascript.table, { es: javascriptEs });
    const editorLocales = { es: spanishEditor };
    const { ed } = listening("javascript", PROGRAM, {
      table,
      editorLocales,
      locale: "es",
    });
    ed.removeNode(find(ed, ["{ a }"])[0]);
    refused(ed, ["Eso dejaría texto que no se puede interpretar"], 0);
  });
});

describe("a program that has parse errors already is not asked about", () => {
  // (the errors say nothing of the delete, and it can be the way to mend them)
  test("a delete that would be refused is made as the rules say", () => {
    const ed = make("javascript", 'export { a } from "b";\nf(;\n');
    expect(ed.errorCount(ed.view.state)).toBeGreaterThan(0);
    ed.removeNode(find(ed, ["{ a }"])[0]);
    expect(textOf(ed)).toBe('export from "b";\nf(;\n');
  });
  test("so is one that would be repaired", () => {
    const ed = make("python", "raise A from b\nf(\n");
    ed.removeNode(find(ed, ["A"])[0]);
    expect(textOf(ed)).toBe("raise from b\nf(\n");
  });
  test("the damage itself goes", () => {
    const ed = make("javascript", "a;\nf(;\n");
    ed.removeNode(ed.roots()[1]);
    expect(ed.errorCount(ed.view.state)).toBe(0);
  });
});

test("the state that a delete was checked with is the one it makes: one parse", () => {
  const ed = make("javascript", "f(1, 2);\n");
  const { reparses } = ed.stats();
  ed.removeNodes(find(ed, ["1"]));
  expect(textOf(ed)).toBe("f(2);\n");
  expect(ed.stats().reparses).toBe(reparses + 1);
});

test("a delete that was only worked out changes nothing, also not for another edit that leaves the same text", () => {
  const program = "a; a;\n";
  const ed = make("javascript", program);
  const [first, second] = ed.roots();
  expect(ed.planDelete([second])).toBeInstanceOf(Function);
  expect(textOf(ed)).toBe(program);
  // (the first one goes: the one that is left is the second)
  ed.removeNodes([first]);
  expect(textOf(ed)).toBe("a;\n");
  expect(ed.roots().map((r) => r.id)).toEqual([second.id]);
});

describe("a move that would leave text that does not parse", () => {
  // (no comma goes with a clause)
  const PROGRAM = "x = [a for b in c]\nf(d)\n";
  function unmoved(ed: Editor): void {
    expect(textOf(ed)).toBe(PROGRAM);
    expect(undoDepth(ed.view.state)).toBe(0);
    expect(ed.said[ed.said.length - 1]).toBe(REFUSED);
  }

  test("moveNode refuses it", () => {
    const { ed, heard } = listening("python", PROGRAM);
    const [head] = find(ed, ["a"]);
    const slot = ed.slotOfNode(head)!;
    ed.moveNode(head, { slot, index: slot.nodes.length });
    unmoved(ed);
    expect(heard).toEqual(["drop-refused"]);
  });

  test("a drop on a block refuses it", () => {
    const program = "a = b + c;\nif (d) e;\n";
    const { ed, heard } = listening("javascript", program);
    const el = (t: string) =>
      ed.renderer.element(find(ed, [t])[0]) as HTMLElement;
    drag(el("if (d) e;")).dropOnto(el("b"));
    expect(textOf(ed)).toBe(program);
    expect(heard).toEqual(["drop-refused"]);
    expect(ed.said[ed.said.length - 1]).toBe(REFUSED);
  });

  test("one that parses is made, and one in a program that has parse errors is not asked about", () => {
    const ed = make("python", "f(a, b)\n");
    const [a] = find(ed, ["a"]);
    ed.moveNode(a, { slot: ed.slotOfNode(a)!, index: 2 });
    expect(textOf(ed)).toBe("f(b, a)\n");
    const bad = make("python", PROGRAM + "g(\n");
    const [head] = find(bad, ["a"]);
    const slot = bad.slotOfNode(head)!;
    bad.moveNode(head, { slot, index: slot.nodes.length });
    expect(textOf(bad)).not.toBe(PROGRAM + "g(\n");
  });
});
