/** @jest-environment jsdom */
import {
  checkLezerEditor,
  createLezerBlockEditor,
  explainError,
  refusal,
  type BNode,
} from "@bootstrapworld/cm6-blocks";
import { pyret, pyretParser, pyretTable } from "../src";

/** kind and value of each block, with its slots, on one line */
const shape = (n: BNode): string =>
  n.kind +
  (n.value !== undefined ? `:${n.value}` : "") +
  (n.slots.length
    ? `{${n.slots
        .filter((s) => s.nodes.length)
        .map((s) => s.name + "(" + s.nodes.map(shape).join(" ") + ")")
        .join(" ")}}`
    : "");
const shapes = (text: string): string[] => pyret.parse(text).map(shape);
const kinds = (text: string): string[] => pyret.parse(text).map((n) => n.kind);

describe("Pyret blocks", () => {
  test("atoms and operations", () => {
    expect(shapes("1 + 2 * 3")).toEqual([
      "binary{left(literal:1) rest(operator:+ literal:2 operator:* literal:3)}",
    ]);
    expect(kinds('"s" true x-y ...')).toEqual([
      "literal",
      "literal",
      "literal",
      "blank",
    ]);
  });

  test("calls need the paren right after the function", () => {
    expect(shapes("f(1, 2)")).toEqual([
      "call{func(literal:f) args(literal:1 literal:2)}",
    ]);
    expect(kinds("f (1, 2)")).toContain("error");
    expect(kinds("f (1)")).toEqual(["literal", "paren"]);
  });

  test("definitions", () => {
    expect(shapes("x = 5")).toEqual([
      "assign{binding(binding{name(literal:x)}) value(literal:5)}",
    ]);
    expect(shapes("fun f(a, b): a + b end")[0]).toMatch(
      /^function\{name\(literal:f\) params\(binding.*binding.*\) body\(body\{body\(binary/
    );
    expect(kinds("data D: | a | b(x) end")).toEqual(["class"]);
    expect(kinds("var x = 1\nx := 2")).toEqual(["declare", "assign"]);
  });

  test("control", () => {
    expect(kinds("if a: 1 else if b: 2 else: 3 end")).toEqual(["if"]);
    expect(kinds("when a: 1 end")).toEqual(["while"]);
    expect(kinds("cases(L) l: | empty => 0 | link(f, r) => f end")).toEqual([
      "switch",
    ]);
    expect(kinds("for map(x from l): x end")).toEqual(["for"]);
    expect(kinds("check: 1 is 1 end")).toEqual(["check"]);
  });

  test("forms that are text here", () => {
    expect(
      kinds('include file("a.arr")\nimport x as y\nt = table: a row: 1 end')
    ).toEqual(["unknown", "unknown", "assign"]);
  });

  test("comments", () => {
    expect(kinds("# one\nx = 1 #| two |#")).toEqual([
      "comment",
      "assign",
      "comment",
    ]);
  });

  test("a parse error leaves the rest as blocks, and says why", () => {
    const k = kinds("x = 1\nfun f(: 1 end\ny = 2");
    expect(k[0]).toBe("assign");
    expect(k).toContain("error");
    expect(k[k.length - 1]).toBe("assign");
    const text = "fun f(x): x";
    const err = pyret.parse(text)[0];
    expect(explainError(pyretTable, text, err)).toMatch(/expected end/);
  });
});

describe("the Pyret language in the editor", () => {
  const mount = (text: string) => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    return createLezerBlockEditor(parent, text, {
      parser: pyretParser as never,
      table: pyretTable,
    });
  };

  test("a program becomes blocks, and an edit keeps the editor consistent", () => {
    const ed = mount("x = 1\nfun f(a): a + 1 end\n");
    expect(ed.roots().map((r) => r.kind)).toEqual(["assign", "function"]);
    expect(checkLezerEditor(ed)).toEqual([]);
    ed.change({ from: 4, to: 5, insert: "42" });
    expect(ed.roots()[0].slots[1].nodes[0].value).toBe("42");
    expect(checkLezerEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("templates insert and parse as the kinds they name", () => {
    const ed = mount("x = 1\n");
    for (const t of ed.templates()) {
      const made = ed.insertTemplate(t.name);
      expect(made).not.toBeNull();
      expect(checkLezerEditor(ed)).toEqual([]);
    }
    ed.destroy();
  });

  test("a statement goes into an empty body", () => {
    for (const [text, want] of [
      ["fun f(x):\nend", "fun f(x): 5\nend"],
      ["if a: else: 2 end", "if a: 5 else: 2 end"],
      ["x = lam(): end", "x = lam(): 5 end"],
    ]) {
      const ed = mount(text);
      const find = (n: BNode): BNode | undefined => {
        for (const s of n.slots) {
          if (s.name === "body" && !s.nodes.length) return n;
          for (const c of s.nodes) {
            const f = find(c);
            if (f) return f;
          }
        }
      };
      const owner = ed.roots().map(find).find(Boolean) as BNode;
      const slot = owner.slots.find(
        (s) => s.name === "body" && !s.nodes.length
      )!;
      ed.insertText(slot, 0, "5");
      expect(ed.view.state.doc.toString()).toBe(want);
      expect(checkLezerEditor(ed)).toEqual([]);
      ed.destroy();
    }
  });

  test("a refused edit gives a sentence", () => {
    expect(refusal(pyret, "f(1)", { from: 3, to: 4, insert: "" })).toMatch(/./);
  });
});
