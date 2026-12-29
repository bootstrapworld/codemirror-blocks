/** @jest-environment jsdom */
import { undo } from "@codemirror/commands";
import { sassParser, sassTable } from "../src";
import { lezerLanguage, localized } from "../../cm6-blocks/src/language/lezer";
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { walk } from "../../cm6-blocks/src/model/doc";
import type { BNode } from "../../cm6-blocks/src/model/types";

const language = lezerLanguage(sassParser as never, localized(sassTable));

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
  ["$x: 1px;", "declaration($x | 1px)"],
  ["$x: a, b c !default;", "comma-declaration($x | a group(b c !default))"],
  ["a.$x: 1;", "declaration(a.$x | 1)"],
  [
    "$m: (a: 1, 'b': 2 3);",
    "declaration($m | map(entry(a | 1) entry('b' | 2 3)))",
  ],
  ["$l: (1, 2);", "declaration($l | comma-paren(1 2))"],
  [
    "a { b: -$x + 2 * 3 }",
    "rule(a | declaration(b | binary(unary(- | $x) + binary(2 * 3))))",
  ],
  ["a { b: $a+1 }", "rule(a | declaration(b | binary($a + 1)))"],
  ["a { b: m.f($x...) }", "rule(a | declaration(b | call(m.f | spread($x))))"],
  [".a-#{$b}, %c { &-d {} }", "rule(.a-#{$b} %c | rule(&-d | ))"],
  [
    "a { font: { size: 1px } }",
    "rule(a | nested-declaration(font | declaration(size | 1px)))",
  ],
  [
    "a { b:hover { c: d } e:f }",
    "rule(a | rule(b:hover | declaration(c | d)) declaration(e | f))",
  ],
  [
    "@mixin m($a, $b: 1, $c...) { @content; }",
    "at-rule(m | $a argument($b | 1) spread($c) | at-rule())",
  ],
  ["@include m;", "at-rule(m | )"],
  ["@include n.m(1, $a: 2);", "at-rule(n.m | 1 argument($a | 2))"],
  ["@include m { a: b }", "at-rule(m |  | declaration(a | b))"],
  ["@include m(1) using ($x) { }", "at-rule(m | 1 | $x | )"],
  ["@function f($a) { @return $a; }", "at-rule(f | $a | at-rule($a))"],
  [
    "@if $a { } @else if not $b { } @else { c: d }",
    "at-rule($a |  | branch(unary(not | $b) | ) branch(declaration(c | d)))",
  ],
  ["@for $i from 1 to $n { }", "at-rule($i | 1 | $n | )"],
  [
    "@each $k, $v in 1, 2 3 { a: b }",
    "at-rule($k $v | 1 group(2 3) | declaration(a | b))",
  ],
  ["@while $i > 0 { }", "at-rule(binary($i > 0) | )"],
  ['@use "a" as b with ($c: 1);', 'at-rule("a" | b | argument($c | 1))'],
  ['@forward "a" show b, $c;', 'at-rule("a" |  | b $c | )'],
  ['@import "a", "b";', 'at-rule("a" "b")'],
  ["// c\n@extend .a !optional;", "// c\nat-rule(.a | !optional)"],
])("the blocks of %j", (code, want) => {
  expect(blocks(code)).toBe(want);
});

test("every template makes a block of its kind", () => {
  for (const [name, t] of Object.entries(sassTable.templates!)) {
    const code = t.text.replace(/\$\{(\w+)\|?([^}]*)\}/g, (_, n, d) => d || n);
    const node = t.stmt
      ? language.parse(code)[0]
      : language.parse(`a { b: ${code} }`)[0].slots[1].nodes[0].slots[1]
          .nodes[0];
    expect([name, node.kind]).toEqual([name, t.kind]);
    walk(node, (n) => expect([name, n.kind]).not.toEqual([name, "error"]));
  }
});

type Editor = ReturnType<typeof createBlockEditor>;
const editor = (code: string): Editor => {
  document.body.innerHTML = "<div></div>";
  return createBlockEditor(
    document.body.firstElementChild as HTMLElement,
    code,
    { parser: sassParser as never, table: sassTable }
  );
};
/** the block whose text is `source` */
const block = (ed: Editor, source: string): BNode => {
  let found: BNode | undefined;
  const text = ed.view.state.doc.toString();
  for (const r of ed.roots())
    walk(
      r,
      (n) =>
        void (found ??= text.slice(n.from, n.to) === source ? n : undefined)
    );
  return found!;
};
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;
const edited = (code: string, edit: (ed: Editor) => void): string => {
  const ed = editor(code);
  edit(ed);
  const out = ed.view.state.doc.toString();
  if (out !== code) undo(ed.view);
  expect(ed.view.state.doc.toString()).toBe(code);
  ed.destroy();
  return out;
};

test.each<[string, string, string, string, string]>([
  // [program, block, list, what is put in, result]
  ["@include m;", "@include m;", "args", "1px", "@include m(1px);"],
  ["@include m { }", "@include m { }", "args", "1px", "@include m(1px) { }"],
  ["@mixin m { }", "@mixin m { }", "params", "$a", "@mixin m($a) { }"],
  [
    "@function f() { }",
    "@function f() { }",
    "params",
    "$a",
    "@function f($a) { }",
  ],
  ["a { }", "a { }", "body", "b: c", "a { b: c }"],
  [
    "@if $a { }",
    "@if $a { }",
    "rest",
    "@else { b: c }",
    "@if $a { } @else { b: c }",
  ],
  ['@use "a";', '@use "a";', "with", "$b: 1", '@use "a" with ($b: 1);'],
  ["$m: ();", "()", "parts", "1", "$m: (1);"],
  ["@extend .a;", "@extend .a;", "flag", "!optional", "@extend .a !optional;"],
])("into %j, %j: %s takes %j", (code, owner, name, what, want) => {
  expect(
    edited(code, (ed) => ed.insertText(slot(block(ed, owner), name), 0, what))
  ).toBe(want);
});

test.each([
  ["@include m(1px);", "1px", "@include m();"],
  ["@include m(1, 2);", "1", "@include m(2);"],
  ["$m: (a: 1, b: 2);", "a: 1", "$m: (b: 2);"],
  ["$x: 1px;", "1px", "$x: ___;"],
  ["a {\n  $x: 1;\n  b: $x;\n}", "$x: 1;", "a {\n  b: $x;\n}"],
  ["@if $a { } @else { }", "$a", "@if ___ { } @else { }"],
  ["@if $a { } @else { }", "@else { }", "@if $a { }"],
  ["@each $a in 1, 2 { }", "2", "@each $a in 1 { }"],
])("without a part, %j: %j is gone", (code, source, want) => {
  expect(edited(code, (ed) => ed.removeNode(block(ed, source)))).toBe(want);
});

test("a comment after the `;` goes with its declaration when it moves", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const ed = createBlockEditor(
    host,
    "a {\n  b: c; // f\n  @include m; // g\n}",
    { parser: sassParser as never, table: sassTable }
  );
  const body = ed.roots()[0].slots.find((s) => s.name === "body")!;
  const second = body.nodes.filter((n) => n.kind !== "comment")[1];
  ed.moveNodes([second], { slot: body, index: 0 });
  const text = ed.view.state.doc.toString();
  host.remove();
  expect(text).toBe("a {\n  @include m; // g\n  b: c; // f\n}");
});
