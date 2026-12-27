/** @jest-environment jsdom */
/*
 * A delete that the table's rules get wrong (what they leave does not parse) is done another way (model/checked-removal.ts). Where none will do it
 * is made all the same, parse errors and all, and so is a move; only one that would leave words in no block is refused (model/loose-words.ts).
 * The programs here are places that no rule covers: where one is added, the test needs another place. Every place: shown-programs.test.ts.
 */
import { redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { pyretEs } from "@bootstrapworld/cmb6-pyret";
import { spanishEditor, withLocales } from "../src";
import type { InternalOptions } from "../src/editor/lezer-view";
import type { BNode } from "../src/model/types";
import { checkBlockEditor } from "../src/editor/check";
import { keysProbe } from "./keys-probe";
import { drag } from "./compat/dnd";
import { all, key, make, OPTS, text as textOf } from "./helpers";

type Editor = ReturnType<typeof make>;
const REFUSED = "That would leave part of the program in no block";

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
/** a cut with the focus on `el` */
function cut(el: HTMLElement): { e: Event; setData: jest.Mock } {
  const setData = jest.fn();
  const e = new Event("cut", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: { setData } });
  el.dispatchEvent(e);
  return { e, setData };
}
/** how many words are in no block */
const looseIn = (ed: Editor): number => keysProbe(ed, false).loose;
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

describe("a delete that leaves a parse error", () => {
  const PROGRAM = 'export { a } from "b";\nf(c);\n';
  const LEFT = 'export from "b";\nf(c);\n';

  test.each<[string, (ed: Editor) => void]>([
    ["Delete", (ed) => key(select(ed, ["{ a }"]), "Delete")],
    ["cut", (ed) => void cut(select(ed, ["{ a }"]))],
    ["removeNode", (ed) => ed.removeNode(find(ed, ["{ a }"])[0])],
  ])("%s: it is made, and what is left is in blocks", (_, act) => {
    const ed = make("javascript", PROGRAM);
    act(ed);
    expect(textOf(ed)).toBe(LEFT);
    expect(ed.errorCount(ed.view.state)).toBeGreaterThan(0);
    expect(ed.said).not.toContain(REFUSED);
    expect(looseIn(ed)).toBe(0);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(undoDepth(ed.view.state)).toBe(1);
    undo(ed.view);
    expect(textOf(ed)).toBe(PROGRAM);
    expect(ed.errorCount(ed.view.state)).toBe(0);
    redo(ed.view);
    expect(textOf(ed)).toBe(LEFT);
  });
});

describe("refused", () => {
  // (without its value the whole line would be in no block)
  const PROGRAM = "type A = Number\nf(c)\n";
  /** nothing changed, nothing to undo or redo, and only the reason is said */
  function refused(ed: Editor, said: string[], before: number): void {
    expect(textOf(ed)).toBe(PROGRAM);
    expect(undoDepth(ed.view.state)).toBe(before);
    expect(redoDepth(ed.view.state)).toBe(0);
    expect(ed.said.slice(-said.length)).toEqual(said);
  }

  test("Delete: the block stays selected", () => {
    const { ed, heard } = listening("pyret", PROGRAM);
    const el = select(ed, ["Number"]);
    const said = ed.said.length;
    key(el, "Delete");
    refused(ed, [REFUSED], 0);
    expect(ed.said.length).toBe(said + 1);
    expect(heard).toEqual(["delete-nothing"]);
    expect(ed.selectedBlocks()).toEqual(find(ed, ["Number"]));
  });

  test("cut: the clipboard stays as it is", () => {
    const { ed, heard } = listening("pyret", PROGRAM);
    const { e, setData } = cut(select(ed, ["Number"]));
    refused(ed, [REFUSED], 0);
    expect(setData).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
    expect(heard).toEqual(["cut-nothing"]);
  });

  test("a drop on the trash can", () => {
    const { ed, heard } = listening("pyret", PROGRAM);
    const bin = document.createElement("div");
    bin.className = "TrashCan";
    document.body.appendChild(bin);
    drag(ed.renderer.element(find(ed, ["Number"])[0]) as HTMLElement).dropOnto(
      bin
    );
    bin.remove();
    refused(ed, [REFUSED], 0);
    expect(heard).toEqual(["drop-refused"]);
  });

  test("removeNode, and one of several blocks; the edits before it can be undone", () => {
    const { ed, heard } = listening("pyret", PROGRAM);
    ed.removeNode(find(ed, ["Number"])[0]);
    refused(ed, [REFUSED], 0);
    ed.removeNodes(find(ed, ["Number", "c"]));
    refused(ed, [REFUSED, REFUSED], 0);
    expect(heard).toEqual(["delete-nothing", "delete-nothing"]);
    ed.removeNodes(find(ed, ["c"]));
    undo(ed.view);
    expect(textOf(ed)).toBe(PROGRAM);
    // (what was undone can still be done again: a refused delete is no edit)
    ed.removeNode(find(ed, ["Number"])[0]);
    expect(redoDepth(ed.view.state)).toBe(1);
    redo(ed.view);
    expect(textOf(ed)).toBe("type A = Number\nf()\n");
  });

  test("in Spanish", () => {
    const table = withLocales(OPTS.pyret.table, { es: pyretEs });
    const editorLocales = { es: spanishEditor };
    const { ed } = listening("pyret", PROGRAM, {
      table,
      editorLocales,
      locale: "es",
    });
    ed.removeNode(find(ed, ["Number"])[0]);
    refused(ed, ["Eso dejaría parte del programa fuera de los bloques"], 0);
  });
});

describe("in a program that has parse errors already", () => {
  test("a delete that adds one is made", () => {
    const program = 'export { a } from "b";\nf(;\n';
    const ed = make("javascript", program);
    expect(ed.errorCount(ed.view.state)).toBeGreaterThan(0);
    ed.removeNode(find(ed, ["{ a }"])[0]);
    expect(textOf(ed)).toBe('export from "b";\nf(;\n');
    undo(ed.view);
    expect(textOf(ed)).toBe(program);
  });
  test("one that the rules get wrong is still repaired", () => {
    const ed = make("python", "raise A from b\nf(\n");
    ed.removeNode(find(ed, ["A"])[0]);
    expect(textOf(ed)).toBe("raise ___ from b\nf(\n");
  });
  test("one that takes more words out of the blocks is refused, one that takes none more is not", () => {
    const program = "end x\ntype A = Number\nf(c)\n";
    const ed = make("pyret", program);
    const loose = looseIn(ed);
    expect(loose).toBeGreaterThan(0);
    ed.removeNode(find(ed, ["Number"])[0]);
    expect(textOf(ed)).toBe(program);
    expect(ed.said[ed.said.length - 1]).toBe(REFUSED);
    ed.removeNode(find(ed, ["c"])[0]);
    expect(textOf(ed)).toBe("end x\ntype A = Number\nf()\n");
    expect(looseIn(ed)).toBe(loose);
  });
  test("the damage itself goes", () => {
    const ed = make("javascript", "a;\nf(;\n");
    ed.removeNode(ed.roots()[1]);
    expect(ed.errorCount(ed.view.state)).toBe(0);
  });
  test("a block that ends with a space, or in the middle of a word, leaves no two words as one", () => {
    const ed = make("python", "x = lambda 1");
    ed.removeNode(find(ed, ["lambda "])[0]);
    expect(textOf(ed)).toBe("x 1");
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

describe("a move", () => {
  const PROGRAM = "x = [a for b in c]\nf(d)\n";
  const el = (ed: Editor, t: string) =>
    ed.renderer.element(find(ed, [t])[0]) as HTMLElement;
  /** before the first root */
  const top = (ed: Editor) => ({
    slot: ed.slotOfNode(ed.roots()[0])!,
    index: 0,
  });

  test("moveNode: one that leaves a parse error is made, drawn, and undone", () => {
    const { ed, heard } = listening("python", PROGRAM);
    const [head] = find(ed, ["a"]);
    const slot = ed.slotOfNode(head)!;
    ed.moveNode(head, { slot, index: slot.nodes.length });
    const after = textOf(ed);
    expect(after).toBe("x = [for b in c a]\nf(d)\n");
    expect(ed.errorCount(ed.view.state)).toBeGreaterThan(0);
    expect(looseIn(ed)).toBe(0);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(heard).not.toContain("drop-refused");
    // (the block that was moved is a block still, and can go back)
    expect(el(ed, "a")).toBeTruthy();
    undo(ed.view);
    expect(textOf(ed)).toBe(PROGRAM);
    redo(ed.view);
    expect(textOf(ed)).toBe(after);
  });

  test("a drop on a block that leaves a parse error is made", () => {
    const program = "a = b + c;\nif (d) e;\n";
    const { ed, heard } = listening("javascript", program);
    drag(el(ed, "if (d) e;")).dropOnto(el(ed, "b"));
    expect(textOf(ed)).not.toBe(program);
    expect(ed.errorCount(ed.view.state)).toBeGreaterThan(0);
    expect(looseIn(ed)).toBe(0);
    expect(heard).not.toContain("drop-refused");
    undo(ed.view);
    expect(textOf(ed)).toBe(program);
  });

  test("moveNode: one that leaves words in no block is refused", () => {
    const program = "a:b(1)\nf(c)\n";
    const { ed, heard } = listening("lua", program);
    ed.moveNode(find(ed, ["1"])[0], top(ed));
    expect(textOf(ed)).toBe(program);
    expect(undoDepth(ed.view.state)).toBe(0);
    expect(heard).toEqual(["drop-refused"]);
    expect(ed.said[ed.said.length - 1]).toBe(REFUSED);
  });

  test("the same in a program that has parse errors already: more words in no block are refused, more errors are not", () => {
    const damaged = PROGRAM + "g(\n";
    const ed = make("python", damaged);
    const errors = ed.errorCount(ed.view.state);
    const [head] = find(ed, ["a"]);
    const slot = ed.slotOfNode(head)!;
    ed.moveNode(head, { slot, index: slot.nodes.length });
    expect(textOf(ed)).toBe("x = [for b in c a]\nf(d)\ng(\n");
    expect(ed.errorCount(ed.view.state)).toBeGreaterThan(errors);
    undo(ed.view);
    expect(textOf(ed)).toBe(damaged);

    const program = "a:b(1)\nf(c)\n)\n";
    const lua = make("lua", program);
    expect(lua.errorCount(lua.view.state)).toBeGreaterThan(0);
    lua.moveNode(find(lua, ["1"])[0], top(lua));
    expect(textOf(lua)).toBe(program);
    expect(lua.said[lua.said.length - 1]).toBe(REFUSED);
  });

  test("one that would close up a word that the block is in the middle of is refused", () => {
    const program = "x = a if b else c d if else e";
    const ed = make("python", program);
    const [block] = find(ed, ["a if b else c "]);
    ed.moveNode(block, top(ed));
    expect(textOf(ed)).toBe(program);
    expect(ed.said[ed.said.length - 1]).toBe(
      "Cannot move there: the code would read differently"
    );
  });

  test("what goes right beside the hole it leaves stays a word of its own", () => {
    const ed = make("javascript", "a  !<b;");
    const [block] = find(ed, ["a  !"]);
    const rest = block.parent!.slots.find((s) => s.name === "rest")!;
    ed.moveNode(block, { slot: rest, index: 0 });
    expect(textOf(ed)).toBe("___ a  ! <b;");
  });

  test("the move keys take a block past a place where it leaves an error, and out again", () => {
    const program = "package main\n\nfunc f() { for a { continue }; g() }";
    const ed = make("go", program);
    ed.focusNode(find(ed, ["a"])[0]);
    const errors = [0];
    const texts = [program];
    const press = (k: string): void => {
      key(ed.renderer.element(ed.focusedNode()!)!, k, {
        altKey: true,
        code: k,
      });
      errors.push(ed.errorCount(ed.view.state));
      texts.push(textOf(ed));
      expect(looseIn(ed)).toBe(0);
    };
    press("PageDown");
    press("PageDown");
    expect(texts[2]).toBe(
      "package main\n\nfunc f() { for { continue } ; g(); a }"
    );
    expect(errors.map((n) => n > 0)).toEqual([false, true, false]);
    undo(ed.view);
    expect(textOf(ed)).toBe(texts[1]);
    undo(ed.view);
    expect(textOf(ed)).toBe(program);
  });
});

describe("a paste, and a template from the toolbar", () => {
  const paste = (ed: Editor, at: string, data: string, over = false): void => {
    const el = over ? select(ed, [at]) : null;
    const [n] = find(ed, [at]);
    if (!over) ed.focusNode(n);
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", {
      value: { getData: () => data },
    });
    (el ?? (ed.renderer.element(n) as HTMLElement)).dispatchEvent(e);
  };
  const box = (ed: Editor): HTMLInputElement | null =>
    ed.view.dom.querySelector("input.blocks-edit");

  test("a template that leaves a parse error goes in, with its edit box", () => {
    const ed = make("sql", "SELECT a FROM t;");
    const { slots } = find(ed, ["SELECT a"])[0];
    const slot = slots.find((x) => x.name === "columns")!;
    expect(ed.insertTemplateAt("order-by", { slot, index: 1 })).not.toBeNull();
    expect(textOf(ed)).toBe("SELECT a, ORDER BY name FROM t;");
    expect(ed.errorCount()).toBeGreaterThan(0);
    expect(looseIn(ed)).toBe(0);
    expect(box(ed)).not.toBeNull();
    undo(ed.view);
    expect(textOf(ed)).toBe("SELECT a FROM t;");
  });

  test.each(["", "\n]"])(
    "a template whose words would be in no block is refused (%j after the program)",
    (more) => {
      const program = `{1; 2}${more}`;
      const { ed, heard } = listening("pyret", program);
      const [slot] = ed.roots()[0].slots;
      for (const put of [
        () => ed.insertTemplate("call", find(ed, ["1"])[0]),
        () => ed.insertTemplateAt("call", { slot, index: 1 }),
      ]) {
        heard.length = 0;
        expect(put()).toBeNull();
        expect(textOf(ed)).toBe(program);
        expect(undoDepth(ed.view.state)).toBe(0);
        expect(heard).toEqual(["drop-refused"]);
        expect(ed.said[ed.said.length - 1]).toBe(REFUSED);
        expect(box(ed)).toBeNull();
      }
    }
  );

  test("a paste whose words would be in no block is refused", () => {
    const program = 'package main\n\nimport "fmt"';
    const { ed, heard } = listening("go", program);
    paste(ed, "package main", '"fmt"');
    expect(textOf(ed)).toBe(program);
    expect(undoDepth(ed.view.state)).toBe(0);
    expect(heard).toEqual(["paste-refused"]);
    expect(ed.said[ed.said.length - 1]).toBe(REFUSED);
    expect(box(ed)).toBeNull();
  });

  test("a paste whose text does not parse opens the red box, also where there are errors already", () => {
    for (const more of ["", "\n)"]) {
      const ed = make("scheme", `(f 1 2)${more}`);
      paste(ed, "1", "g ]");
      expect(box(ed)!.value).toBe("g ]");
      expect(textOf(ed)).toBe(`(f 1 2)${more}`);
    }
  });

  test("what is pasted right beside a word does not become one with it", () => {
    const ed = make("python", "x = (a*b)");
    paste(ed, "a", "a*b");
    // (`aa*b` would parse)
    expect(textOf(ed)).toBe("x = (a*b)");
    expect(box(ed)!.value).toBe("a*b");
    const js = make("javascript", "a = ~d;");
    paste(js, "~", "zz", true);
    expect(textOf(js)).not.toContain("zzd");
  });
});
