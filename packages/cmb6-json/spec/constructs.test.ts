/** @jest-environment jsdom */
// How JSON's table behaves in the editor: what is a block, what is an error, and what an edit writes.
import { jsonParser, jsonTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";
import { type EditorInternals } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { lezerLanguage } from "../../cm6-blocks/src/language/lezer";
import { fillTemplate } from "../../cm6-blocks/src/language/writing";
import type { BNode } from "../../cm6-blocks/src/model/types";

const OPTIONS = { parser: jsonParser as never, table: jsonTable };
const language = lezerLanguage(jsonParser as never, jsonTable);

const edit = (text: string): EditorInternals => drawn(OPTIONS, text).ed;
const textOf = (ed: EditorInternals): string => ed.view.state.doc.toString();
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;
const body = (n: BNode): BNode[] => slot(n, "body").nodes;
const ok = (ed: EditorInternals) => expect(checkBlockEditor(ed)).toEqual([]);
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots.flatMap((s) => s.nodes.map(shape)).join(" ")})`
    : n.value!;

describe("what is a block", () => {
  test.each([
    ['{"a": 1}', 'object(property("a" 1))'],
    ['[true, null, "x", []]', 'array(true null "x" array())'],
    ["{}", "object()"],
    ["-1.5e3", "-1.5e3"],
  ])("%j", (text, expected) => {
    expect(language.parse(text).map(shape).join(" ")).toBe(expected);
  });
});

describe("errors", () => {
  test.each(["[1,]", '{"a": 1,}', "{a: 1}", "1 2", "// c\n{}", '{"a":}', "["])(
    "%j is no block text",
    (text) => {
      const ed = edit(text);
      ed.setMode("text");
      expect(ed.setMode("blocks")).toBeTruthy();
    }
  );

  test.each(["", "\n", "  \n"])("%j has nothing wrong with it", (text) => {
    expect(edit(text).modeProblem()).toBeNull();
  });
});

describe("edits", () => {
  const insert = (text: string, at: number, what: string): string => {
    const ed = edit(text);
    ed.insertText(slot(ed.roots()[0], "body"), at, what);
    ok(ed);
    return textOf(ed);
  };

  test("a member joins those of its line, or gets a line", () => {
    expect(insert("[1, 2]", 2, "3")).toBe("[1, 2, 3]");
    expect(insert("[1, 2]", 0, "0")).toBe("[0, 1, 2]");
    expect(insert("[\n  1\n]", 1, "2")).toBe("[\n  1,\n  2\n]");
    expect(insert('{\n  "a": 1\n}', 1, '"b": 2')).toBe(
      '{\n  "a": 1,\n  "b": 2\n}'
    );
    expect(insert("[]", 0, "1")).toBe("[1]");
    expect(insert("{}", 0, '"a": 1')).toBe('{"a": 1}');
  });

  test("removing a member takes its comma", () => {
    for (const [text, at, expected] of [
      ["[1, 2, 3]", 0, "[2, 3]"],
      ["[1, 2, 3]", 2, "[1, 2]"],
      ["[1]", 0, "[]"],
      ['{"a": 1, "b": 2}', 1, '{"a": 1}'],
      ["[\n  1,\n  2\n]", 1, "[\n  1\n]"],
    ] as const) {
      const ed = edit(text);
      ed.removeNode(body(ed.roots()[0])[at]);
      expect(textOf(ed)).toBe(expected);
      ok(ed);
    }
  });

  test("a part that cannot be missing leaves a blank", () => {
    const ed = edit('{"a": 1}');
    ed.removeNode(slot(body(ed.roots()[0])[0], "value").nodes[0]);
    expect(textOf(ed)).toBe('{"a": "___"}');
    ok(ed);
  });

  test("no comment is written", () => {
    const ed = edit('{"a": [1]}');
    ed.setComment(body(ed.roots()[0])[0], "hello");
    expect(textOf(ed)).toBe('{"a": [1]}');
  });

  test("each template is a block of its kind", () => {
    for (const [name, t] of Object.entries(jsonTable.templates!)) {
      const source = fillTemplate(jsonTable, name).text;
      // (a property stands in an object)
      const text = name === "property" ? `{${source}}` : source;
      let node = language.parse(text)[0];
      if (name === "property") node = node.slots[0].nodes[0];
      expect(node.kind).toBe(t.kind);
    }
  });
});
