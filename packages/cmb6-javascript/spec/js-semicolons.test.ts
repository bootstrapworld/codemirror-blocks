/** @jest-environment jsdom */
// JavaScript: whatever the editor writes or removes, no statement is read as the rest of the line above it (`asiChanges`).
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { parser as jsParser } from "@lezer/javascript";
import { javascriptTable } from "@bootstrapworld/cmb6-javascript";

describe("javascript: nothing runs into its neighbour", () => {
  const make = (text: string): any => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    return createBlockEditor(el, text, {
      parser: jsParser,
      table: javascriptTable,
    } as never);
  };
  const statements = (ed: any): string[] =>
    ed
      .roots()
      .map((r: BNode) =>
        ed.view.state.doc.sliceString(r.from, r.to).replace(/;$/, "")
      );

  test("a template written above such a line", () => {
    const ed = make("a.b(c);\n[1, 2, 3];");
    ed.insertTemplateAt("array", { at: 7 });
    expect(statements(ed)).toEqual([
      "a.b(c)",
      "[undefined, undefined]",
      "[1, 2, 3]",
    ]);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test.each(["[1]", "(a)", "-1", "+x", "`t`", "/re/"])(
    "%s dropped under a line with no `;`",
    (block) => {
      const ed2 = make(`x;\n${block};\nb`);
      ed2.moveNodes([ed2.roots()[1]], { at: ed2.view.state.doc.length });
      expect(statements(ed2)).toEqual(["x", "b", block]);
    }
  );

  test("removing the line between two", () => {
    const ed = make("a\nb;\n[1];");
    ed.removeNode(ed.roots()[1]);
    expect(statements(ed)).toEqual(["a", "[1]"]);
  });
});
