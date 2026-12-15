/** @jest-environment jsdom */
/* Constructs that needed more than a row. Each case: the words that must be drawn, and the oracle. */
import { parser } from "@lezer/python";
import { pythonTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";
import { EditorInternals } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";

const OPTIONS = { parser: parser as never, table: pythonTable };

test.each<[string, string[]]>([
  [
    "async def f(a):\n    async for x in y:\n        pass\n",
    ["async", "def", "for"],
  ],
])("%j draws its words", (text, words) => {
  const d = drawn(OPTIONS, text);
  for (const w of words) expect(d.words).toContain(w);
});

describe("paired clauses and entries (Python)", () => {
  const kinds = (ed: EditorInternals): string[] => {
    const out: string[] = [];
    const w = (n: import("../../cm6-blocks/src/model/types").BNode): void => {
      out.push(n.kind + (n.keyword ? ":" + n.keyword : ""));
      n.slots.forEach((s) => s.nodes.forEach(w));
    };
    ed.roots().forEach(w);
    return out;
  };
  test("elif and else are branches with a test and a body", () => {
    const { ed } = drawn(
      OPTIONS,
      "if x:\n    a\nelif y:\n    b\nelse:\n    c\n"
    );
    const k = kinds(ed);
    expect(k.filter((x) => x === "branch:elif").length).toBe(1);
    expect(k.filter((x) => x === "branch:else").length).toBe(1);
    expect(k.filter((x) => x === "keyword").length).toBe(0);
    const branches = ed.roots()[0].slots.find((s) => s.name === "rest")!.nodes;
    expect(branches.map((b) => b.slots.map((s) => s.nodes.length))).toEqual([
      [1, 1],
      [0, 1],
    ]);
  });
  test("try, except with a name, finally", () => {
    const { ed } = drawn(
      OPTIONS,
      "try:\n    a\nexcept E as e:\n    b\nfinally:\n    c\n"
    );
    const branches = ed.roots()[0].slots.find((s) => s.name === "rest")!.nodes;
    expect(branches.map((b) => b.keyword)).toEqual(["except", "finally"]);
  });
  test("a dict is a list of entries, key and value", () => {
    const { ed } = drawn(OPTIONS, 'd = {"a": 1, "b": f(2)}\n');
    expect(kinds(ed).filter((x) => x === "entry").length).toBe(2);
    expect(ed.renderer.element(ed.roots()[0]).textContent).toContain(":");
  });
  test("deleting and inserting a branch keeps the text a program", () => {
    const { ed } = drawn(
      OPTIONS,
      "if x:\n    a\nelif y:\n    b\nelse:\n    c\n"
    );
    const rest = ed.roots()[0].slots.find((s) => s.name === "rest")!;
    ed.removeNode(rest.nodes[0]);
    expect(ed.view.state.doc.toString()).toBe("if x:\n    a\nelse:\n    c\n");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.insertText(
      ed.roots()[0].slots.find((s) => s.name === "rest")!,
      1,
      "elif z:\n    d"
    );
    expect(checkBlockEditor(ed)).toEqual([]);
  });
});
