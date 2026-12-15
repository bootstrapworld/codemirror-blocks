/** @jest-environment jsdom */
import { rustParser, rustTable, punctuationChanges } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import type { BNode, TextChange } from "../../cm6-blocks/src/model/types";
import { mulberry32 } from "../../cm6-blocks/spec/soak-gen";
import { soak } from "./soak";

const language = lezerLanguage(rustParser as never, localized(rustTable));

/** a block as `kind(parts)`, a value as its text */
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots
        .map((s) => s.nodes.map(shape).join(" "))
        .join(" | ")})`
    : n.value!;
const blocks = (code: string): string =>
  language.parse(code).map(shape).join("\n");

test.each([
  ["use a::{b, c as d};", "import(a::{b, c as d})"],
  ["pub use a::*;", "import(a::*)"],
  ["fn f() {}", "function(f |  |  |  |  | block())"],
  [
    "pub async fn f<T: Clone>(x: &mut T) -> Vec<T> where T: Copy { x }",
    "function(f | <T: Clone> | parameter(x | &mut T) | Vec<T> | where T: Copy | block(x))",
  ],
  ["let mut x: i32 = 5;", "let(x | i32 | 5)"],
  ["let x;", "let(x |  | )"],
  [
    "let Some(x) = y else { return; };",
    "let(Some(x) |  | y | block(statement(return())))",
  ],
  ["x += 1;", "statement(assign(x | += | 1))"],
  ["a.b(c)?.await;", "statement(await(try(call(member(a | b) | c))))"],
  [
    "match x { 1 | 2 => a, Some(y) if y > 0 => y, _ => () }",
    "match(x | item-list(arm( | 1 | 2 |  | a) arm( | Some(y) | guard(binary(y | > 0)) | y) arm( | _ |  | ())))",
  ],
  [
    "if let Some(x) = y { x } else if b { 2 } else { 3 }",
    "if(let(Some(x) |  | y) | block(x) | if(b | block(2) | block(3)))",
  ],
  [
    "'a: for i in 0..n { break 'a; }",
    "for('a | i | range(0 .. n) | block(statement(jump('a | ))))",
  ],
  [
    "struct P { pub x: i32 }",
    "type-definition(P |  |  | item-list(field(x | i32)))",
  ],
  [
    "enum E { A, B(i32), C = 4 }",
    "type-definition(E |  |  | item-list(variant(A |  | ) variant(B | (i32) | ) variant(C |  | 4)))",
  ],
  [
    "impl<T> fmt::Display for P<T> {}",
    "impl(<T> | fmt::Display | P<T> |  | block())",
  ],
  [
    "#[test]\nfn f() {}",
    "attributed(#[test] | function(f |  |  |  |  | block()))",
  ],
  ['println!("{}", a.b);', 'macro(println | macro-arguments("{}" a.b))'],
  ["let v = [0; 8];", "let(v |  | array(0 | 8))"],
  [
    "let c = move |a, b: u8| a;",
    "let(c |  | closure(parameter(a | ) parameter(b | u8) |  | a))",
  ],
  ["// c\n/* a /* nested */ */", "// c\n/* a /* nested */ */"],
  ["macro_rules! m { () => {} }", "macro_rules! m { () => {} }"],
])("the blocks of %j", (code, want) => {
  expect(blocks(code)).toBe(want);
});

test("every template makes a block of its kind", () => {
  for (const [name, t] of Object.entries(rustTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_m, hole, text) =>
      text ? text : "__"
    );
    // (a value, alone, is what a `let` holds)
    const top = language.parse(t.stmt ? code : `let v = ${code};`)[0];
    const node = t.stmt ? top : top.slots[2].nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
  }
});

/** `code` with `|` where text goes in: the text after `adjustChanges` */
const fixed = (code: string, insert: string, remove = ""): string => {
  const from = code.indexOf("|");
  const text = code.replace("|", "");
  const changes: TextChange[] = punctuationChanges(text, [
    { from, to: from + remove.length, insert },
  ]);
  return [...changes]
    .reverse()
    .reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);
};

test.each([
  // a block's value put before a statement, or with one put after it
  [
    "fn f() {\n    |let y = 1;\n}",
    "x\n    ",
    "fn f() {\n    x;\n    let y = 1;\n}",
  ],
  ["fn f() {\n    x|\n}", "\n    y", "fn f() {\n    x;\n    y\n}"],
  ["fn f() { x| }", " y", "fn f() { x; y }"],
  ["x|", "\nlet y = 1;", "x;\nlet y = 1;"],
  [
    "fn f() {\n    // c\n    x|\n    // d\n}",
    "\n    y()",
    "fn f() {\n    // c\n    x;\n    y()\n    // d\n}",
  ],
  // a line that would go on the statement before it
  [
    "fn f() {\n    x.y()|\n}",
    "\n    (a, b)",
    "fn f() {\n    x.y();\n    (a, b)\n}",
  ],
  ["fn f() {\n    x|\n}", "\n    *p = 1;", "fn f() {\n    x;\n    *p = 1;\n}"],
  // a struct value needs its `;`, an `if` does not
  [
    "fn f() {\n    |x = 2;\n}",
    "P { a: 1 }\n    ",
    "fn f() {\n    P { a: 1 };\n    x = 2;\n}",
  ],
  [
    "fn f() {\n    |x = 2;\n}",
    "if a {}\n    ",
    "fn f() {\n    if a {}\n    x = 2;\n}",
  ],
  // the `,` of a match arm
  [
    "match x {\n    A => 1|\n}",
    "\n    B => 2",
    "match x {\n    A => 1,\n    B => 2\n}",
  ],
  ["match x { A => 1| }", " B => 2", "match x { A => 1, B => 2 }"],
  // nothing to do
  ["fn a() {}|", "\nfn b() {}", "fn a() {}\nfn b() {}"],
  ["let a = [\n    |2,\n];", "1,\n    ", "let a = [\n    1,\n    2,\n];"],
  ["let a = b +| c;", "\n    d +", "let a = b +\n    d + c;"],
])("punctuation: %j with %j", (code, insert, want) => {
  expect(fixed(code, insert)).toBe(want);
});

test("a value moved off the end of a body gets its `;`", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "fn f() {\n    g();\n    x\n}\n", {
    parser: rustParser as never,
    table: rustTable,
  });
  const body = () => ed.roots()[0].slots[5].nodes[0].slots[0];
  ed.moveNode(body().nodes[1], { slot: body(), index: 0 });
  expect(ed.view.state.doc.toString()).toBe("fn f() {\n    x;\n    g();\n}\n");
  ed.destroy();
});

test("an item put into a struct gets a `,`", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "struct P {\n    x: i32,\n}\n", {
    parser: rustParser as never,
    table: rustTable,
  });
  const fields = ed.roots()[0].slots[3].nodes[0].slots[0];
  ed.insertText(fields, 0, "y: u8");
  expect(ed.view.state.doc.toString()).toBe(
    "struct P {\n    y: u8,\n    x: i32,\n}\n"
  );
  ed.destroy();
});

test("the soak's programs parse", () => {
  const bad: string[] = [];
  for (let seed = 1; seed <= 300; seed++) {
    const code = soak.program(mulberry32(seed));
    rustParser.parse(code).iterate({
      enter: (n) => {
        if (n.type.isError && bad[bad.length - 1] !== code) bad.push(code);
      },
    });
  }
  expect(bad.slice(0, 3)).toEqual([]);
  for (const code of soak.start) expect(blocks(code)).not.toMatch(/⚠/);
});
