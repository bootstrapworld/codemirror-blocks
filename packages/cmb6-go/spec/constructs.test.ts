/** @jest-environment jsdom */
import { goParser, goTable } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode } from "../../cm6-blocks/src/model/types";
import { mulberry32 } from "../../cm6-blocks/spec/soak-gen";
import { soak } from "./soak";

const language = lezerLanguage(goParser as never, localized(goTable));

/** a block as `kind(parts)`, a value as its text */
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots
        .map((s) => s.nodes.map(shape).join(" "))
        .join(" | ")})`
    : n.value!;
const blocks = (code: string): string =>
  language.parse(code).map(shape).join("\n");
/** the blocks of what is in a function */
const inside = (code: string): string => {
  const fn = language.parse(`func f() {\n${code}\n}`)[0];
  return fn.slots[fn.slots.length - 1].nodes[0].slots[0].nodes
    .map(shape)
    .join(" ");
};

test.each([
  ["package main", "import(main)"],
  ['import "fmt"', 'import(import-spec( | "fmt"))'],
  [
    'import (\n\t"fmt"\n\tm "math"\n)',
    'declaration-group(import-spec( | "fmt") import-spec(m | "math"))',
  ],
  ["var a, b int = 1, 2", "declare(a b | int | 1 2)"],
  [
    "const (\n\tA = iota\n\tB\n)",
    "declaration-group(const(A |  | iota) const(B |  | ))",
  ],
  [
    "type P struct {\n\tX, Y int\n\t*Q\n}",
    "type-definition(P |  | struct-type(item-list(field(X Y |  | int) field( | Q))))",
  ],
  [
    "type S interface {\n\tArea() float64\n\t~int | string\n}",
    "type-definition(S |  | struct-type(item-list(method(Area |  | float64) type-set(~int string))))",
  ],
  ["type A = []int", "type-definition(A | []int)"],
  [
    "func f(a, b int, c ...string) (int, error) {}",
    "function(f |  | parameter(a b | int) parameter(c | string) | results(parameter( | int) parameter( | error)) | block())",
  ],
  [
    "func (p *P) Get[T any](x T) T {}",
    "method(receiver(parameter(p | *P)) | Get | [T any] | parameter(x | T) | T | block())",
  ],
])("the blocks of %j", (code, want) => {
  expect(blocks(code)).toBe(want);
});

test.each([
  ["x := <-ch", "declare(x | receive(ch))"],
  ["ch <- x + 1", "send(ch | binary(x | + 1))"],
  [
    "i++\nx += 2\na, b = b, a",
    "assign(i | ++) assign(x | += | 2) assign(a b | b a)",
  ],
  [
    "if err := g(); err != nil {\n} else if ok {\n}",
    "if(declare(err | call(g | )) | binary(err | != nil) | block() | if( | ok | block() | ))",
  ],
  [
    "for i := 0; i < 3; i++ {\n}",
    "for(for-clause(declare(i | 0) binary(i | < 3) assign(i | ++)) | block())",
  ],
  ["for _, x := range xs {\n}", "for(range(_ x | xs) | block())"],
  ["for {\nbreak\n}", "for( | block(jump()))"],
  [
    "switch x {\ncase 1, 2:\n\tf()\ndefault:\n}",
    "switch( | x | switchbody(case(1 2) call(f | ) default:))",
  ],
  [
    "switch v := x.(type) {\ncase int:\n}",
    "switch( | v | x | switchbody(case(int)))",
  ],
  [
    "select {\ncase v, ok := <-ch:\ncase out <- 1:\ncase <-done:\n}",
    "switch(switchbody(case(declare(v ok | receive(ch))) case(send(out | 1)) case(receive(done))))",
  ],
  ["go work(1)\ndefer close(ch)", "go(call(work | 1)) defer(call(close | ch))"],
  [
    'm := map[string]int{"a": 1}',
    'declare(m | composite(map[string]int | item-list(field-value("a" | 1))))',
  ],
  [
    "s := a[1:]\nt := a[:2]\nu := a[1:2]",
    "declare(s | index(a | 1)) declare(t | index(a | 2)) declare(u | index(a | 1 | 2))",
  ],
  [
    "p := make([]int, 3)\nq := append(p, p...)",
    "declare(p | call(make | []int 3)) declare(q | call(append | p p))",
  ],
  ["return x.y[0], nil", "return(index(member(x | y) | 0) nil)"],
  [
    "go func() {\n\twg.Done()\n}()",
    "go(call(closure( |  | block(call(member(wg | Done) | ))) | ))",
  ],
])("in a function, the blocks of %j", (code, want) => {
  expect(inside(code)).toBe(want);
});

test("every template makes a block of its kind", () => {
  for (const [name, t] of Object.entries(goTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_m, hole, text) =>
      text ? text : "__"
    );
    // (a value, alone, is what a variable holds)
    const top = language.parse(t.stmt ? code : `v := ${code}`)[0];
    const node = t.stmt ? top : top.slots[1].nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
  }
});

const edit = (code: string) => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  return createBlockEditor(parent, code, {
    parser: goParser as never,
    table: goTable,
  });
};

test("a parameter put into an empty list goes between its parentheses", () => {
  for (const [code, want] of [
    ["func f() {}\n", "func f(x int) {}\n"],
    ["func (p P) f() {}\n", "func (p P) f(x int) {}\n"],
    ["var g = func() {}\n", "var g = func(x int) {}\n"],
  ]) {
    const ed = edit(code);
    let fn = ed.roots()[0];
    if (fn.kind === "declare") fn = fn.slots[2].nodes[0];
    ed.insertText(
      fn.slots.find((s) => s.name === "params")!,
      0,
      "x int"
    );
    expect(ed.view.state.doc.toString()).toBe(want);
    ed.destroy();
  }
});

test("the soak's programs parse", () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 300; seed++) {
    const code = soak.program(mulberry32(seed));
    goParser.parse(code).iterate({
      enter: (n) => {
        if (n.type.isError && bad[bad.length - 1] !== code) bad.push(code);
      },
    });
  }
  expect(bad.slice(0, 3)).toEqual([]);
  for (const code of soak.start) expect(blocks(code)).not.toMatch(/⚠/);
});

test.each([
  ["y = a + f(b)", "assign(y | binary(a | + call(f | b)))"],
  ["y = p.x - q.x", "assign(y | binary(member(p | x) | - member(q | x)))"],
  ["y = n * s[i]", "assign(y | binary(n | * index(s | i)))"],
  ["y = !ok.v", "assign(y | unary(! | member(ok | v)))"],
  [
    "y = <-time.After(d)",
    "assign(y | receive(call(member(time | After) | d)))",
  ],
  ["for range ch {\n}", "for(range( | ch) | block())"],
])("operators bind more loosely than calls: %j", (code, want) => {
  expect(inside(code)).toBe(want);
});

test("a line break after `true`, `false` or `nil` ends the statement", () => {
  expect(inside("a = true\nb = false\nreturn nil // c\nd++")).toBe(
    "assign(a | true) assign(b | false) return(nil) // c assign(d | ++)"
  );
});

// (Go's rule: a block comment with no line break in it is like a space, one with a line break is like a line break)
test.each([
  ["a := 1 /* c */\nb++", "declare(a | 1) /* c */ assign(b | ++)"],
  [
    "a++ /* c */ /* d */ \t\nb++",
    "assign(a | ++) /* c */ /* d */ assign(b | ++)",
  ],
  ["f() /* c */ // d\nb++", "call(f | ) /* c */ // d assign(b | ++)"],
  ["a := 1 /* c\n */ b++", "declare(a | 1) /* c\n */ assign(b | ++)"],
  [
    "a := 1 /* c */ /* d\n */ b++",
    "declare(a | 1) /* c */ /* d\n */ assign(b | ++)",
  ],
  ["a := 1 /***/\nb++", "declare(a | 1) /***/ assign(b | ++)"],
  ["return /* c */\nb++", "return() /* c */ assign(b | ++)"],
  ["a := 1 /* c */", "declare(a | 1) /* c */"],
  // (no end of a statement here)
  ["a := 1 /* c */ + 2", "declare(a | binary(1 | /* c */ + 2))"],
  ["a := /* c\n */ 1", "declare(a | /* c\n */ 1)"],
  ["a := 1 + /* c */\n2", "declare(a | binary(1 | + /* c */ 2))"],
  ["f(1 /* c */)\nb++", "call(f | 1 /* c */) assign(b | ++)"],
  ["{ b++ /* c */ }", "block(assign(b | ++) /* c */)"],
  ["{ b++ /* c\n */ }", "block(assign(b | ++) /* c\n */)"],
])("a block comment at the end of a statement: %j", (code, want) => {
  expect(inside(code)).toBe(want);
});

test("a block comment at the end of a line outside a function", () => {
  expect(
    blocks("package main /* 1 */\nvar a = 1 /* 2 */\nvar b = 2 /* 3 */")
  ).toBe(
    "import(main)\n/* 1 */\ndeclare(a |  | 1)\n/* 2 */\ndeclare(b |  | 2)\n/* 3 */"
  );
});

test("a comment changed where it ends a statement is read again", () => {
  const ed = edit("func f() {\n\ta := 1 /* c */ + 2\n\tb++\n}\n");
  const at = ed.view.state.doc.toString().indexOf(" + 2");
  ed.view.dispatch({ changes: { from: at, to: at + 4 } });
  expect(ed.roots().map(shape)).toEqual([
    "function(f |  |  |  | block(declare(a | 1) /* c */ assign(b | ++)))",
  ]);
  ed.view.dispatch({ changes: { from: at, insert: " - 3" } });
  expect(ed.roots().map(shape)).toEqual([
    "function(f |  |  |  | block(declare(a | binary(1 | /* c */ - 3)) assign(b | ++)))",
  ]);
  ed.destroy();
});
