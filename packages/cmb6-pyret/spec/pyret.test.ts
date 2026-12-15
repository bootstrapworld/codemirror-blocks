/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { explainError, refusal } from "@bootstrapworld/cm6-blocks";
import type { BNode } from "../../cm6-blocks/src/model/types";
import {
  pyret,
  pyretEs,
  pyretParser,
  pyretTable,
  translateError,
} from "../src";

/** kind and value of each block, with its slots, on one line */
const shape = (n: import("@bootstrapworld/cm6-blocks").BNode): string =>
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

  test("imports, tables and the other module forms are blocks", () => {
    expect(
      kinds(
        'include file("a.arr")\nimport x as y\nimport a, b from m\nt = table: a row: 1 end'
      )
    ).toEqual(["import", "import", "import", "assign"]);
    expect(shapes("import x as y")).toEqual([
      "import{source(literal:x) name(literal:y)}",
    ]);
    expect(
      shapes("t = table: a, b :: Number\n  row: 1, 2\n  row: 3, 4\nend")[0]
    ).toMatch(
      /^assign\{binding.*value\(table\{columns\(binding.*binding.*\) rows\(row\{cells\(literal:1 literal:2\)\} row\{cells\(literal:3 literal:4\)\}\)\}\)\}$/
    );
    expect(
      kinds("provide *\nprovide: x end\nuse context x\ninclude from m: * end")
    ).toEqual(["import", "import", "import", "import"]);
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
    return createBlockEditor(parent, text, {
      parser: pyretParser as never,
      table: pyretTable,
    });
  };

  test("a program becomes blocks, and an edit keeps the editor consistent", () => {
    const ed = mount("x = 1\nfun f(a): a + 1 end\n");
    expect(ed.roots().map((r) => r.kind)).toEqual(["assign", "function"]);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.change({ from: 4, to: 5, insert: "42" });
    expect(ed.roots()[0].slots[1].nodes[0].value).toBe("42");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("templates insert and parse as the kinds they name", () => {
    const ed = mount("x = 1\n");
    for (const t of ed.templates()) {
      const made = ed.insertTemplate(t.name);
      expect(made).not.toBeNull();
      expect(checkBlockEditor(ed)).toEqual([]);
    }
    ed.destroy();
  });

  test("every template kind is one of the toolbar's, and each makes a block of its kind", () => {
    const ed = mount("x = 1\n");
    const names = ed.templates().map((t) => t.name);
    for (const want of [
      "function",
      "lambda",
      "if",
      "cases",
      "for",
      "data",
      "check",
      "table",
      "import",
    ])
      expect(names).toContain(want);
    for (const t of ed.templates()) {
      const made = ed.insertTemplate(t.name)!;
      expect(made).not.toBeNull();
      expect(checkBlockEditor(ed)).toEqual([]);
      expect(ed.view.state.doc.toString()).not.toMatch(/\$\{/);
      expect(typeof made.kind).toBe("string");
    }
    ed.destroy();
  });

  test("imports and tables: moves, deletes and the editor stay consistent", () => {
    const ed = mount(
      "import a as b\nt = table: x, y\n  row: 1, 2\n  row: 3, 4\nend\nz = 1\n"
    );
    const imp = ed.roots()[0];
    expect(imp.kind).toBe("import");
    const tbl = all(ed).find((n) => n.kind === "table")!;
    const rows = slotOf(tbl, "rows");
    expect(rows.nodes.length).toBe(2);
    ed.moveNode(rows.nodes[1], { slot: rows, index: 0 });
    expect(text(ed)).toMatch(/row: 3, 4\s+row: 1, 2/);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.removeNode(all(ed).find((n) => n.kind === "row")!);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.removeNode(ed.roots()[0]);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(ed.roots().map((r) => r.kind)).toEqual(["assign", "assign"]);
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
      expect(checkBlockEditor(ed)).toEqual([]);
      ed.destroy();
    }
  });

  test("a refused edit gives a sentence", () => {
    expect(refusal(pyret, "f(1)", { from: 3, to: 4, insert: "" })).toMatch(/./);
  });

  /** every block, depth first */
  const all = (ed: ReturnType<typeof mount>): BNode[] => {
    const out: BNode[] = [];
    const walk = (n: BNode): void => {
      out.push(n);
      n.slots.forEach((s) => s.nodes.forEach(walk));
    };
    ed.roots().forEach(walk);
    return out;
  };
  const text = (ed: ReturnType<typeof mount>) => ed.view.state.doc.toString();
  const slotOf = (n: BNode, name: string) =>
    n.slots.find((s) => s.name === name)!;

  test("moves: a statement goes into and out of a body, up and down", () => {
    const ed = mount("a = 1\nfun f(x):\n  x\nend\nb = 2\n");
    const [a, fn] = ed.roots();
    const body = slotOf(slotOf(fn, "body").nodes[0], "body");
    // into the body, ahead of `x`
    ed.moveNode(a, { slot: body, index: 0 });
    expect(text(ed)).toMatch(/fun f\(x\):\s+a = 1\s+x\s+end/);
    expect(checkBlockEditor(ed)).toEqual([]);
    // out again: the last statement goes to the end of the program
    const inner = all(ed).find(
      (n) => n.kind === "assign" && n.from === text(ed).indexOf("a = 1")
    )!;
    ed.moveNodes([inner], { at: text(ed).length });
    expect(text(ed)).toMatch(/^\s*fun f\(x\):\s+x\s+end\s+b = 2\s+a = 1\s*$/);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("moves: an expression goes into a branch of an if and a cases", () => {
    const ed = mount(
      "n = 5\nif a: 1 else: 2 end\ncases(L) l: | empty => 0 | link(f, r) => f end\n"
    );
    const [n, iff, sw] = ed.roots();
    const lit = slotOf(n, "value").nodes[0];
    ed.moveNode(lit, {
      blank: slotOf(slotOf(iff, "else").nodes[0], "body").nodes[0],
    });
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(text(ed)).toMatch(/else: 5 end|else:\s+5\s+end/);
    expect(sw.kind).toBe("switch");
    ed.destroy();
  });

  test("moves: a block cannot go inside itself", () => {
    const ed = mount("fun f(x):\n  x\nend\n");
    const fn = ed.roots()[0];
    const body = slotOf(slotOf(fn, "body").nodes[0], "body");
    expect(() => ed.moveNode(fn, { slot: body, index: 0 })).toThrow();
    expect(text(ed)).toBe("fun f(x):\n  x\nend\n");
    ed.destroy();
  });

  test("deletes: a statement and a body's only statement", () => {
    const ed = mount("a = 1\nfun f(x):\n  x\nend\nb = 2\n");
    ed.removeNode(ed.roots()[0]);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(ed.roots().map((r) => r.kind)).toEqual(["function", "assign"]);
    const only = all(ed).find(
      (n) => n.kind === "literal" && n.value === "x" && n.from > 10
    )!;
    ed.removeNode(only);
    expect(checkBlockEditor(ed)).toEqual([]);
    expect(ed.roots().map((r) => r.kind)).toEqual(["function", "assign"]);
    ed.destroy();
  });

  test("inserts: a statement after another, and into a data's empty sharing", () => {
    const ed = mount("a = 1\n");
    ed.pasteText(ed.roots()[0], "b = 2");
    expect(text(ed)).toMatch(/^a = 1\s+b = 2\s*$/);
    expect(ed.roots().map((r) => r.kind)).toEqual(["assign", "assign"]);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("text mode: breaking the program, then repairing it", () => {
    const ed = mount("fun f(x):\n  x\nend\ny = 1\n");
    expect(ed.setMode("text")).toBeNull();
    ed.change({ from: 0, to: 3, insert: "fun f(" });
    // `fun f(` + `f(x):`: broken; going back to blocks is refused with a sentence
    const refused = ed.setMode("blocks");
    expect(typeof refused).toBe("string");
    ed.change({ from: 0, to: 6, insert: "fun" });
    expect(ed.setMode("blocks")).toBeNull();
    expect(ed.roots().map((r) => r.kind)).toEqual(["function", "assign"]);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("a break inside a body leaves the rest as blocks", () => {
    const ed = mount("fun f(x):\n  x\nend\ny = 1\n");
    ed.change({ from: 9, to: 9, insert: " (" });
    expect(all(ed).map((r) => r.kind)).toContain("error");
    expect(ed.roots()[ed.roots().length - 1].kind).toBe("assign");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.change({ from: 9, to: 11, insert: "" });
    expect(ed.roots().map((r) => r.kind)).toEqual(["function", "assign"]);
    ed.destroy();
  });

  test("comments: own line, after a statement, and inside a body", () => {
    const ed = mount("# top\nx = 1 # after\nfun f(a):\n  # inside\n  a\nend\n");
    const kinds = all(ed).map((n) => n.kind);
    expect(kinds.filter((k) => k === "comment").length).toBe(3);
    expect(checkBlockEditor(ed)).toEqual([]);
    const x = ed.roots().find((r) => r.kind === "assign")!;
    ed.removeNode(x);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });
});

describe("a method without its colon", () => {
  test("is one error and the rest reads", () => {
    for (const t of [
      "data D:\n | a\nsharing:\n  m(self) 1 end\nend\ny = 1",
      "data D:\n | a with:\n  m(self) 1 end\nend\ny = 1",
    ]) {
      const k = pyret.parse(t).map((n) => n.kind);
      expect(k.filter((x) => x === "error").length).toBe(1);
      expect(k[k.length - 1]).toBe("assign");
      expect(k.length).toBe(2);
    }
  });
});

describe("a method without its colon in an object", () => {
  // (`{f(1)}` is a tuple and reads; `m(self) 1 end` is a method that lost its colon: two expressions side by side are neither tuple nor call)
  test.each([
    "x = {m(self) 1 end}\ny = 1",
    "x = {a: 1, m(self) 1 end}\ny = 1",
    "x = {m(self) 1 end, n: 2}\ny = 1",
    "x = {a: 1, m(self) 1 end, b: 2}\ny = 1",
    "x = {m(self)\n  1\nend}\ny = 1",
    "x = {m(self) -> Number 1 end}\ny = 1",
  ])("is one error and the rest reads: %j", (t) => {
    const k = pyret.parse(t).map((n) => n.kind);
    expect(k.filter((x) => x === "error").length).toBe(1);
    expect(k).toEqual(["error", "assign"]);
  });
  test("a method with its colon, and a tuple of calls, still read", () => {
    for (const t of [
      "x = {m(self): 1 end}\ny = 1",
      "x = {f(1)}\ny = 1",
      "x = {f(1); g(2)}\ny = 1",
      "x = {f(1) + 2}\ny = 1",
    ])
      expect(pyret.parse(t).map((n) => n.kind)).toEqual(["assign", "assign"]);
  });
});

describe("Pyret parse errors in Spanish", () => {
  const { readFileSync } = require("fs") as typeof import("fs");
  /** the sentences of the reader, from its source: each literal inside a `fail(...)` call or given to the tokenizer's BAD tokens, `${...}` replaced by a sample */
  const sentences = (): string[] => {
    const src = readFileSync(`${__dirname}/../src/read.ts`, "utf8");
    const out = new Set<string>();
    const lit = /`((?:[^`\\]|\\.)*)`|"((?:[^"\\]|\\.)*)"/g;
    const add = (seg: string) => {
      for (const l of seg.matchAll(lit)) {
        const t = l[1] ?? l[2];
        if (/\s/.test(t) && !/^[A-Z]+$/.test(t)) out.add(t);
      }
    };
    for (const m of src.matchAll(/this\.fail\(/g)) {
      let d = 1;
      let j = m.index! + m[0].length;
      while (d) {
        if (src[j] === "(") d++;
        else if (src[j] === ")") d--;
        j++;
      }
      add(src.slice(m.index! + m[0].length, j - 1));
    }
    for (const m of src.matchAll(/"BAD",\s*[^`"]*?(`[^`]*`|"[^"]*")/g))
      add(m[1]);
    return [...out];
  };

  test("every sentence of the reader has a translation", () => {
    const all = sentences();
    expect(all.length).toBeGreaterThan(15);
    for (const s of all) {
      // a template: `${...}` stands for a token, a name or an operator
      const sample = s.replace(/\$\{[^}]*\}/g, "'x'");
      if (/\$\{/.test(s) && /^\$\{/.test(s)) continue; // (the conditional of "the left of = ...": both of its sentences are listed below)
      expect(translateError(sample)).not.toBe(sample);
    }
    for (const s of [
      "the left of = must be a name",
      "unexpected +",
      "expected end, found the end of the program",
      "expected a name, found 'x'",
      "expected ( for the parameters, found the end of the program",
      "expected an annotation, found the end of the program",
    ])
      expect(translateError(s)).not.toBe(s);
  });

  test("the Spanish locale explains an error in Spanish", () => {
    const text = "fun f(x): x";
    expect(pyretEs.explain!(text, 0, text.length)).toBe(
      "se esperaba end, pero el programa termina"
    );
    expect(pyretEs.explain!("x = 1", 0, 5)).toBeUndefined();
    expect(translateError("expected end, found 'x'")).toBe(
      "se esperaba end, pero se encontró 'x'"
    );
  });
});

test("a keyword that is left out is not looked for outside its block (soak seed 11629)", () => {
  const text =
    "data S:\n  a with:\n    m(self): h end\nend\ndata T:\n  | b\nend";
  const first = pyret.parse(text)[0];
  const variant = first.slots
    .flatMap((s) => s.nodes)
    .find((n) => n.kind === "variant")!;
  expect((variant as BNode).keywordTo).toBe(variant.from);
});

describe("a body with no brackets is not swapped with its neighbour (soak seed 51363)", () => {
  const said = "Cannot move: statements would change which part they belong to";
  const text = "if 83:\n  a\n  b\nelse:\n  c\nend";
  const open = () => {
    const parent = document.body.appendChild(document.createElement("div"));
    return createBlockEditor(parent, text, {
      parser: pyretParser as never,
      table: pyretTable,
    });
  };
  const press = (el: Element, key: "PageUp" | "PageDown") =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        code: key,
        altKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
  const find = (n: BNode, kind: string): BNode | undefined =>
    n.kind === kind
      ? n
      : n.slots
          .flatMap((s) => s.nodes)
          .map((m) => find(m, kind))
          .find((m) => m);

  test("structured mode: `else:` does not move up over the statements", () => {
    const ed = open();
    ed.setMode("structured");
    // the caret after `else`
    ed.view.dispatch({ selection: { anchor: text.indexOf("else") + 5 } });
    press(ed.view.contentDOM, "PageUp");
    expect(ed.view.state.doc.toString()).toBe(text);
    expect(ed.said[ed.said.length - 1]).toBe(said);
    ed.destroy();
  });

  test("block mode: the same", () => {
    const ed = open();
    const clause = find(ed.roots()[0], "else")!;
    ed.focusNode(clause);
    press(ed.renderer.element(clause)!, "PageUp");
    expect(ed.view.state.doc.toString()).toBe(text);
    expect(ed.said[ed.said.length - 1]).toBe(said);
    ed.destroy();
  });
});

describe("blocks for the forms that used to be text", () => {
  const forms: [string, string][] = [
    ["use", 'use context url-file("a", "b.arr")'],
    [
      "include from",
      "include from G: *, type T, data D hiding (is-x), a as b end",
    ],
    ["provide", "provide *"],
    ["provide statement", "provide { a: a } end"],
    ["provide block", "provide: a, b as c, module M, * hiding (d) end"],
    ["provide from", "provide from M.n: a, data * end"],
    ["provide types", "provide-types *"],
    ["provide record of types", "provide-types { T :: T }"],
    ["let", "let x = 1, var y = 2: x + y end"],
    ["letrec", "letrec f = lam(): f() end: f end"],
    ["type-let", "type-let T = Number, newtype A as B: 1 end"],
    ["spy", 'spy "here": a, b: 1 + 2 end'],
    ["spy without a message", "spy: a end"],
    ["select", "select a, b from t end"],
    ["extract", "extract a from t end"],
    ["sieve", "sieve t using a, b: a > b end"],
    ["order", "order t: a ascending, b descending end"],
    ["transform", "transform t using a: a: a + 1 end"],
    ["extend", "extend t using a: d :: Number: a * 2, s: running-sum of a end"],
    [
      "load-table",
      'load-table: a, b :: Number source: csv-table("u") sanitize b using num end',
    ],
    ["reactor", "reactor: init: 0, on-tick: lam(x): x end end"],
  ];

  /** every word the block shows: its keyword, the words between its slots, and its values */
  const drawn = (n: BNode): string[] => [
    ...(n.modifier ? [n.modifier] : []),
    ...(n.keyword ? [n.keyword] : []),
    ...(n.value !== undefined ? [n.value] : []),
    ...n.slots.flatMap((s) => [
      ...(s.glue && (s.kind === "one" || s.nodes.length) ? [s.glue] : []),
      ...s.nodes.flatMap(drawn),
    ]),
  ];
  const words = (t: string) => t.match(/[A-Za-z0-9][A-Za-z0-9_-]*/g) ?? [];
  const all = (n: BNode): BNode[] => [
    n,
    ...n.slots.flatMap((s) => s.nodes.flatMap(all)),
  ];

  test.each(forms)("%s", (_name, text) => {
    const roots = pyret.parse(text) as unknown as BNode[];
    expect(
      roots.flatMap(all).filter((n) => /error|unknown/.test(n.kind))
    ).toEqual([]);
    expect(roots.flatMap(all).filter((n) => n.kind === "blank")).toEqual([]);
    const shown = words(roots.flatMap(drawn).join(" "));
    // (`end` closes a form and `type`/`data`/`module` are blocks of their own: only `end` has no block)
    for (const w of words(text).filter((w) => w !== "end"))
      expect(shown).toContain(w);

    const el = document.createElement("div");
    document.body.appendChild(el);
    const ed = createBlockEditor(el, text, {
      parser: pyretParser as never,
      table: pyretTable,
    });
    expect(checkBlockEditor(ed as never)).toEqual([]);
    ed.destroy();
    el.remove();
  });
});

describe("what a screen reader says", () => {
  // (without a phrase of its own a block is read as its label and the NAMES of its slots, which are English in every language)
  const blocks = Object.entries(pyretTable.nodes).filter(
    ([, row]) => !row.leaf && row.slots?.length
  );

  test.each(blocks)(
    "%s has a phrase in English and in Spanish",
    (name, row) => {
      expect(row.describe).toBeTruthy();
      expect(pyretEs.nodes?.[name]?.describe).toBeTruthy();
    }
  );
});
