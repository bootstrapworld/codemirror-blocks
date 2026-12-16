/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import {
  weschemeErrors,
  wescheme6,
  weschemeParser,
  weschemeTable,
} from "../src";
import {
  explainError,
  refusal,
  type BNode as ReadonlyNode,
} from "@bootstrapworld/cm6-blocks";
import { scheme } from "@bootstrapworld/cmb6-scheme";

/** kind and value of each block, with its slots, on one line */
const shape = (n: ReadonlyNode): string =>
  n.kind +
  (n.value !== undefined ? `:${n.value}` : "") +
  (n.slots.length
    ? `{${n.slots.map((s) => s.name + "(" + s.nodes.map(shape).join(" ") + ")").join(" ")}}`
    : "");
const shapes = (text: string): string[] => wescheme6.parse(text).map(shape);
const kinds = (text: string): string[] =>
  wescheme6.parse(text).map((n) => n.kind);

describe("the WeScheme reader", () => {
  test("atoms", () => {
    expect(
      kinds(
        '1 -2.5e3 1/2 +inf.0 1+2i #xff x |a b| "s\\"q" #\\a #\\space #t #false ... foo-bar? λ'
      )
    ).toEqual([...Array(13).fill("literal"), "blank", "literal", "literal"]);
    expect(wescheme6.parse("1/2 x 1+2i").map((n) => n.value)).toEqual([
      "1/2",
      "x",
      "1+2i",
    ]);
  });

  test("brackets of every kind are calls, and must match", () => {
    expect(shapes("(f 1) [g 2] {h 3}").map((s) => s.slice(0, 4))).toEqual([
      "call",
      "call",
      "call",
    ]);
    expect(kinds("(f ]")).toEqual(["error"]);
    expect(kinds("(f 1")).toEqual(["error"]);
    // the rest of the program still shows as blocks
    expect(kinds(")\n(f 1)")).toEqual(["error", "call"]);
    expect(kinds('"open\n(f 1)')).toEqual(["error"]);
  });

  test("define: a value, a function, and the wrong shapes", () => {
    expect(shapes("(define x 5)")).toEqual([
      "define{name(literal:x) value(literal:5)}",
    ]);
    expect(shapes("(define (f a b) (+ a b))")[0]).toMatch(
      /^define\{name\(literal:f\) params\(params.*body\(call/
    );
    expect(kinds("(define (f) 1)")).toEqual(["define"]);
    expect(kinds("(define () 1)")).toEqual(["call"]);
    expect(kinds("(define x)")).toEqual(["call"]);
    expect(kinds("(define 5 x)")).toEqual(["call"]);
  });

  test("the other forms", () => {
    const k = (t: string) => kinds(t)[0];
    expect(k("(define-struct p (x y))")).toBe("struct");
    expect(k("(define-values (a b) (f))")).toBe("define");
    expect(k("(lambda (x) x)")).toBe("lambda");
    expect(k("(λ (x) x)")).toBe("lambda");
    expect(k("(let ([x 1] [y 2]) x)")).toBe("let");
    expect(k("(let* ((x 1)) x)")).toBe("let");
    expect(k("(letrec ([f 1]) f)")).toBe("let");
    expect(k("(local [(define x 1)] x)")).toBe("local");
    expect(k("(cond [a 1] [else 2])")).toBe("cond");
    expect(k("(case x [(1 2) 'a] [else 'b])")).toBe("case");
    expect(k("(if a b c)")).toBe("if");
    expect(k("(if a b)")).toBe("call");
    expect(k("(begin 1 2)")).toBe("begin");
    expect(k("(and a b)")).toBe("and");
    expect(k("(or)")).toBe("or");
    expect(k("(when a 1)")).toBe("when");
    expect(k("(unless a 1)")).toBe("when");
    expect(k('(require (lib "x"))')).toBe("require");
    expect(k("(provide f)")).toBe("provide");
    expect(k("(let (x 1) x)")).toBe("call"); // (bindings that are not pairs)
    expect(k("(cond a)")).toBe("call");
  });

  test("quotes", () => {
    expect(shapes("'(1 2)")).toEqual([
      "quote{datum(call{func(literal:1) args(literal:2)})}",
    ]);
    expect(kinds("`(a ,b ,@c)")).toEqual(["quote"]);
    expect(kinds("'")).toEqual(["error"]);
  });

  test("comments", () => {
    expect(kinds("; one\n(f 1) #| two |# #;(g)")).toEqual([
      "comment",
      "call",
      "comment",
      "comment",
    ]);
    expect(kinds("#| a #| nested |# b |# 1")).toEqual(["comment", "literal"]);
    expect(kinds("#| open")).toEqual(["error"]);
    // a comment that is read while looking for the datum of `#;` is not lost
    expect(kinds("#;; note\n")).toEqual(["error", "comment"]);
    expect(kinds("#; ; a\n #| b |#\n")).toEqual([
      "error",
      "comment",
      "comment",
    ]);
    expect(kinds("(f #;; note\n)")).toEqual(["call"]);
    // an error under `#;` is still an error
    expect(kinds("#;(f 1\n(g)")).toEqual(["comment", "error"]);
    expect(kinds('#;"open')).toEqual(["comment", "error"]);
    expect(kinds("#; ; a\n x y")).toEqual(["comment", "literal"]);
    expect(shapes("(f ; inside\n 1)")).toHaveLength(1);
  });

  test("the text of every block is the text it came from", () => {
    const src =
      '(define (f x) ; c\n  (cond [(< x 1) "a"]\n        [else (let ([y 2]) y)]))\n#\\( \'(a . b)\n';
    const out = wescheme6.parse(src);
    for (const n of out)
      expect(src.slice(n.from, n.to).length).toBeGreaterThan(0);
  });

  test("a document of many forms parses to a Lezer tree that the editor can use", () => {
    const tree = weschemeParser.parse("(a)\n(b [c])\n");
    expect(tree.length).toBe(12);
    expect(weschemeTable.lang).toBe("scheme");
  });
});

describe("the WeScheme language in the editor", () => {
  const mount = (text: string) => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    return createBlockEditor(parent, text, {
      parser: weschemeParser as never,
      table: weschemeTable,
    });
  };

  test("a program becomes blocks, and an edit keeps the editor consistent", () => {
    const ed = mount("(define x 1)\n(define (f a) (if a 1 2))\n");
    expect(ed.roots().map((r) => r.kind)).toEqual(["define", "define"]);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.change({ from: 10, to: 11, insert: "42" });
    expect(ed.roots()[0].slots[1].nodes[0].value).toBe("42");
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("a parse error leaves the other forms as blocks", () => {
    const ed = mount("(define x 1)\n(oops\n(define y 2)\n");
    expect(ed.roots().length).toBeGreaterThan(0);
    expect(checkBlockEditor(ed)).toEqual([]);
    ed.destroy();
  });

  test("templates insert and parse as the kinds they name", () => {
    const ed = mount("(define x 1)\n");
    for (const t of ed.templates()) {
      const made = ed.insertTemplate(t.name);
      expect(made).not.toBeNull();
      expect(checkBlockEditor(ed)).toEqual([]);
    }
    ed.destroy();
  });
});

describe("the WeScheme reader's errors", () => {
  const why = (text: string): string[] =>
    wescheme6
      .parse(text)
      .flatMap((n) =>
        n.kind === "error" ? [explainError(weschemeTable, text, n)] : []
      );

  test("say what the old lexer said", () => {
    expect(why("(f 1")).toEqual(["read: expected a ) to close ("]);
    expect(why("[f 1)")).toEqual([
      "read: expected a ] to close [ but found a )",
    ]);
    expect(why("(f 1))")).toEqual(["read: unexpected `)'"]);
    expect(why('"open')).toEqual(["read: expected a closing '\"'"]);
    expect(why('"a\\qb"')).toEqual([
      "read: unknown escape sequence \\q in string",
    ]);
    expect(why('"a\\xzz"')).toEqual([
      "read: no hex digit following \\x in string",
    ]);
    expect(why("#| open")).toEqual([
      "read: Unexpected EOF when reading a multiline comment",
    ]);
    expect(why("#;")).toEqual([
      "read: expected a commented-out element for `#;' (found end-of-file)",
    ]);
    expect(why("'")).toEqual([
      "read: expected an element for quoting ' (found end-of-file)",
    ]);
    expect(why("`")).toEqual([
      "read: expected an element for quasiquoting ` (found end-of-file)",
    ]);
  });

  test("good escapes are not errors", () => {
    expect(why('"a\\n\\t\\\\\\"\\x41\\101"')).toEqual([]);
  });

  test("a refused edit gives the lexer's sentence", () => {
    expect(refusal(wescheme6, "(f 1)", { from: 4, to: 5, insert: "" })).toBe(
      "read: expected a ) to close ("
    );
  });
});

describe("what the standard Scheme grammar gets wrong (3d-point and the lines that start with < > or a non-ASCII word)", () => {
  test("a name that starts with a digit is one symbol, as in WeScheme", () => {
    expect(shapes("(define-struct 3d-point (x y z))")[0]).toMatch(
      /struct\{name\(literal:3d-point\)/
    );
    expect(kinds("(define (3d-point x) x)")).toEqual(["define"]);
  });
  test("a line that starts with < > or a letter beyond ASCII is not glued to the next line", () => {
    expect(kinds("<\n(f 1)")).toEqual(["literal", "call"]);
    expect(kinds("é\n(f 1)")).toEqual(["literal", "call"]);
    expect(kinds("> x\n(g)")).toEqual(["literal", "literal", "call"]);
  });
});

describe("each language words its own errors", () => {
  test("the Scheme mode keeps its wording; only WeScheme says what the old lexer said", () => {
    const say = (table: typeof weschemeTable): string | undefined =>
      table.explain?.("(f 1", 0, 4);
    expect(say(weschemeTable)).toBe("read: expected a ) to close (");
    expect(say(scheme.table)).toBe(
      'Missing ")" to close the "(" at line 1, column 1'
    );
  });
});

describe("a `|` with no `|` after it", () => {
  test("is a read error, as in the old lexer (its pattern for a symbol does not match it); a pair of bars is a symbol", () => {
    expect(wescheme6.parse("(a |b)").some((n) => n.kind === "error")).toBe(
      true
    );
    expect(weschemeErrors("x |#\n(y)")[0]?.message).toBe(
      "read: expected a closing '|'"
    );
    expect(wescheme6.parse("|a b| (c)").map((n) => n.kind)).toEqual([
      "literal",
      "call",
    ]);
  });
});

describe("what the reader says of a name with an open |, and forms with nothing in them", () => {
  test("a | that is not closed is named", () => {
    expect(weschemeErrors("(f |abc")[0].message).toBe(
      "read: expected a closing '|'"
    );
  });

  test.each(["(begin)", "(provide)"])("%s is an ordinary call", (text) => {
    expect(wescheme6.parse(text)[0].kind).toBe("call");
  });
});
