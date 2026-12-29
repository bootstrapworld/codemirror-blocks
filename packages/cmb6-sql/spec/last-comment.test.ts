/** @jest-environment jsdom */
// The comment after the last item of a clause that is written over several lines is that item's, as those of the others are.
import { sqlParser, sqlTable } from "../src";
import {
  createBlockEditor,
  type EditorInternals,
} from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import type { BNode } from "../../cm6-blocks/src/model/types";

/** the editor with `code`, and the columns that its first clause selects */
function open(code: string): { ed: EditorInternals; columns: BNode[] } {
  const parent = document.body.appendChild(document.createElement("div"));
  const ed = createBlockEditor(parent, code, {
    parser: sqlParser as never,
    table: sqlTable,
  });
  const clause = ed.roots()[0].slots[0].nodes[0];
  const { nodes } = clause.slots.find((s) => s.name === "columns")!;
  return { ed, columns: nodes.filter((n) => n.kind !== "comment") };
}
const text = (ed: EditorInternals): string => {
  expect(checkBlockEditor(ed)).toEqual([]);
  return ed.view.state.doc.toString();
};
const CODE = "SELECT\n  a, -- one\n  b -- two\nFROM t WHERE x = 1;";

test("it is shown on the last item, but on one line it is the clause's", () => {
  const two = open(CODE);
  expect(two.ed.commentOf(two.columns[1])?.value).toBe("-- two");
  const one = open("SELECT a, b -- two\nFROM t;");
  expect(one.ed.commentOf(one.columns[1])).toBeNull();
  expect(one.ed.commentOf(one.columns[1].slot!.owner)?.value).toBe("-- two");
});

test("an item moved after the last comes after its comment, and the last takes its own along", () => {
  const want = "SELECT\n  b, -- two\n  a -- one\nFROM t WHERE x = 1;";
  const down = open(CODE);
  const { slot } = down.columns[0];
  down.ed.moveNodes([down.columns[0]], {
    slot: slot!,
    index: slot!.nodes.length,
  });
  expect(text(down.ed)).toBe(want);
  // (put above the others, the comment is on a line of its own: a comma cannot come after it)
  const up = open(CODE);
  up.ed.moveNodes([up.columns[1]], { slot: up.columns[1].slot!, index: 0 });
  expect(text(up.ed)).toBe(
    "SELECT\n  -- two\n  b,\n  a -- one\nFROM t WHERE x = 1;"
  );
});

test("pasting after the last, and clearing its comment", () => {
  const paste = open(CODE);
  paste.ed.pasteText(paste.columns[1], "c");
  expect(text(paste.ed)).toBe(CODE.replace("b -- two", "b, -- two\n  c"));
  const clear = open(CODE);
  clear.ed.setComment(clear.columns[1], "");
  expect(text(clear.ed)).toBe(CODE.replace(" -- two", ""));
});

test("nothing is written after the comment on its line when the clause moves", () => {
  const { ed, columns } = open(CODE);
  const clause = columns[0].slot!.owner;
  ed.moveNodes([clause], { slot: clause.slot!, index: 2 });
  expect(text(ed)).toMatch(/b -- two\nWHERE x = 1;$/);
});
