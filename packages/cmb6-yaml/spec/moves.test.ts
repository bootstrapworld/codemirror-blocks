/** @jest-environment jsdom */
// What goes from one place to another in YAML: its lines get the indentation of the new place, and it is written as an item, a pair or a value there.
import { undo } from "@codemirror/commands";
import { make, all, text } from "../../cm6-blocks/spec/helpers";
import type { EditorInternals } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode, Slot } from "../../cm6-blocks/src/model/types";

/** the pair, the item or the value that starts with `source` (not the mapping or the list that it is the first of) */
function find(ed: EditorInternals, source: string): BNode {
  const at = text(ed).indexOf(source);
  const found = all(ed).find(
    (b) => b.from === at && !["blank", "mapping", "sequence"].includes(b.kind)
  );
  if (at < 0 || !found) throw new Error(`no block ${source}`);
  return found;
}
/** the mapping or the list that starts with `source` */
const listAt = (ed: EditorInternals, source: string): BNode =>
  find(ed, source).slot!.owner;
/** the list that the block which starts with `source` is in, and its place there */
function placeOf(ed: EditorInternals, source: string) {
  const b = find(ed, source);
  const slot = (b.slot ?? ed.doc.program.slots[0]) as Slot;
  return { slot, index: slot.nodes.indexOf(b) };
}
const holes = (ed: EditorInternals): BNode[] =>
  all(ed).filter((b) => b.kind === "blank");

/** `program` with a block moved by `to`: what starts with `source`, or what `source` finds; undone, it is as it was */
function moved(
  program: string,
  source: string | ((ed: EditorInternals) => BNode),
  to: (ed: EditorInternals) => Parameters<EditorInternals["moveNode"]>[1]
): string {
  const ed = make("yaml", program);
  const b = typeof source === "string" ? find(ed, source) : source(ed);
  ed.moveNodes([b], to(ed), true);
  const out = text(ed);
  expect(ed.errorCount()).toBe(0);
  undo(ed.view);
  expect(text(ed)).toBe(program);
  ed.destroy();
  return out;
}

describe("a move in YAML", () => {
  test("a pair keeps the shape of its lines, and those of a block of text", () => {
    expect(
      moved(
        "a:\n  b:\n    run: |\n      one\n        two\n\n      three\n    x: 1\nc: 2\n",
        "run",
        (ed) => placeOf(ed, "c: 2")
      )
    ).toBe("a:\n  b:\n    x: 1\nrun: |\n  one\n    two\n\n  three\nc: 2\n");
  });

  test("an indentation that is written out (`|2`) still holds", () => {
    expect(
      moved("a:\n  b: |2\n      x\n    y\n  c: 1\nd: 2\n", "b: |2", (ed) =>
        placeOf(ed, "d: 2")
      )
    ).toBe("a:\n  c: 1\nb: |2\n    x\n  y\nd: 2\n");
  });

  test("a string of lines goes along", () => {
    expect(
      moved('a:\n  b: "x\n    y"\n  c: 1\nd: 2\n', 'b: "x', (ed) =>
        placeOf(ed, "d: 2")
      )
    ).toBe('a:\n  c: 1\nb: "x\n  y"\nd: 2\n');
  });

  test("the first pair of an item: the next one takes its place after the `-`", () => {
    expect(
      moved("- a: 1\n  b: 2\n- c: 3\n", "a: 1", (ed) => placeOf(ed, "c: 3"))
    ).toBe("- b: 2\n- a: 1\n  c: 3\n");
  });

  test("a pair among items becomes an item", () => {
    expect(
      moved("a:\n  - x\n  - y\nb:\n  c: 1\n", "b:", (ed) => placeOf(ed, "- y"))
    ).toBe("a:\n  - x\n  - b:\n      c: 1\n  - y\n");
  });

  test("an item among pairs loses its `- `", () => {
    expect(
      moved("a:\n  - x: 1\n    y: 2\n  - z\nb: 3\n", "- x: 1", (ed) =>
        placeOf(ed, "b: 3")
      )
    ).toBe("a:\n  - z\nx: 1\ny: 2\nb: 3\n");
  });

  test("a value among pairs becomes a key", () => {
    expect(moved("a: [x, y]\nb: 3\n", "x", (ed) => placeOf(ed, "b: 3"))).toBe(
      "a: [y]\nx:\nb: 3\n"
    );
    expect(
      moved("- |\n  t\n   u\n- b: 3\n", "|", (ed) => placeOf(ed, "b"))
    ).toBe("- \n- ? |\n    t\n     u\n  b: 3\n");
  });

  test("a list or a mapping as the value of a key goes below it", () => {
    expect(
      moved(
        "a:\nb:\n  c: 1\n  d: 2\n",
        (ed) => listAt(ed, "c: 1"),
        (ed) => ({
          blank: holes(ed)[0],
        })
      )
    ).toBe("a:\n  c: 1\n  d: 2\nb:\n");
    // (the comment stays on the line of the key)
    expect(
      moved(
        "a: # why\nb:\n  - c\n",
        (ed) => listAt(ed, "- c"),
        (ed) => ({ blank: holes(ed)[0] })
      )
    ).toBe("a: # why\n  - c\nb:\n");
    expect(
      moved("a: # why\nb: |\n  c\n", "|", (ed) => ({ blank: holes(ed)[0] }))
    ).toBe("a: | # why\n  c\nb: \n");
  });

  test("an item in a list on one line, and a pair as a value there", () => {
    expect(
      moved("a: [1, 2]\nb:\n  - c\n  - d\n", "- c", (ed) => placeOf(ed, "2"))
    ).toBe("a: [1, c, 2]\nb:\n  - d\n");
    expect(
      moved("a: {b: , c: 2}\n", "c: 2", (ed) => ({ blank: holes(ed)[0] }))
    ).toBe("a: {b: {c: 2}}\n");
  });

  test("a comment goes with its block", () => {
    expect(
      moved("a: 1 # one\n# about b\nb:\n  c: 2\n", "a: 1", (ed) =>
        placeOf(ed, "c: 2")
      )
    ).toBe("# about b\nb:\n  a: 1 # one\n  c: 2\n");
  });
});

describe("other edits in YAML", () => {
  test("a value that is deleted leaves its key, and what is put there again reads the same", () => {
    const program = "a:\n  b: 1\n  c: 2\nd: 3\n";
    const ed = make("yaml", program);
    ed.removeNodes([listAt(ed, "b: 1")]);
    expect(text(ed)).toBe("a:\nd: 3\n");
    ed.pasteText(holes(ed)[0], "b: 1\nc: 2");
    expect(text(ed)).toBe(program);
  });

  test("a value written over with a mapping goes to the next line", () => {
    const ed = make("yaml", "a:\n  b: 1\n");
    ed.replaceWithTexts(find(ed, "1"), ["c: 2\nd: 3"]);
    expect(text(ed)).toBe("a:\n  b:\n    c: 2\n    d: 3\n");
  });

  test("copied text starts at column 0", () => {
    const ed = make("yaml", "a:\n  - b: |\n      x\n       y\n    c: 1\n");
    expect(ed.copyText(find(ed, "- b"))).toBe("- b: |\n    x\n     y\n  c: 1");
    expect(ed.copyText(find(ed, "|"))).toBe("|\n  x\n   y");
  });

  test("lines that are put in a list get its indentation", () => {
    const ed = make("yaml", "a:\n  b: 1\n  c: 2\n");
    ed.insertText(placeOf(ed, "c: 2").slot, 1, "d:\n  e: 3");
    expect(text(ed)).toBe("a:\n  b: 1\n  d:\n    e: 3\n  c: 2\n");
  });

  test("a template takes the form of its place", () => {
    const ed = make("yaml", "a:\n  - x\n");
    ed.insertTemplateAt("mapping", { ...placeOf(ed, "- x"), index: 1 });
    expect(text(ed)).toBe("a:\n  - x\n  - key:\n      name: ___\n");
  });
});
