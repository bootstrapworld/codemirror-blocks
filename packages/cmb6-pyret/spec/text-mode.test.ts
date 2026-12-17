/** @jest-environment jsdom */
import { getIndentation } from "@codemirror/language";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { pyretParser, pyretTable } from "../src";

const mount = (text: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, text, {
    parser: pyretParser as never,
    table: pyretTable,
  });
};

/** the highlighting classes CodeMirror gives a highlighted token (`ͼ` and a number) */
const colored = (ed: ReturnType<typeof mount>) =>
  [...ed.view.contentDOM.querySelectorAll("span")].filter((s) =>
    /(^|\s)ͼ/.test(s.className)
  );

describe("Pyret in text mode has the language of the site", () => {
  test("code is colored in text mode and structured mode, and not inside blocks", () => {
    const ed = mount("fun f(x): x + 1 end\n");
    expect(colored(ed)).toHaveLength(0);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(ed.setMode("text")).toBeNull();
    expect(colored(ed).length).toBeGreaterThan(0);
    expect(ed.setMode("structured")).toBeNull();
    expect(colored(ed).length).toBeGreaterThan(0);
    expect(ed.setMode("blocks")).toBeNull();
    expect(colored(ed)).toHaveLength(0);
    expect(checkBlockEditor(ed)).toEqual([]);
  });

  test("the language indents a body and takes `end` back out", () => {
    const ed = mount("fun f(x):\n  x\nend\n");
    ed.setMode("text");
    const s = ed.view.state;
    expect(getIndentation(s, s.doc.line(2).from)).toBe(2);
    expect(getIndentation(s, s.doc.line(3).from)).toBe(0);
  });
});
