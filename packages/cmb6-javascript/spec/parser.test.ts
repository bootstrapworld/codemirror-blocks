/** @jest-environment jsdom */
/* The parser does not mend a text with JSX or TypeScript, which are switched off (src/parser.ts): after a stray `>` nothing was in a block. */
import * as fs from "fs";
import * as path from "path";
import type { Parser } from "@lezer/common";
import { parser as lezerParser } from "@lezer/javascript";
import { javascriptParser, javascriptTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";

const OPTIONS = { parser: javascriptParser as never, table: javascriptTable };
const treeOf = (parser: Parser, text: string): string =>
  parser.parse(text).toString();

test.each([
  ">>> 3;",
  ">>= 3;",
  ">= x;",
  "> > 3;",
  "f(>> 3)",
  "f(<a/>, 2);",
  "x = <b/>;",
])("%j: what comes after it is a statement, and all is drawn", (stray) => {
  const text = `f(1);\n${stray}\ng(2);`;
  const tree = javascriptParser.parse(text);
  expect(tree.toString()).not.toMatch(/JSX(Element|Text)|TypeParamList/);
  const last = tree.topNode.lastChild!;
  expect([last.name, text.slice(last.from, last.to)]).toEqual([
    "ExpressionStatement",
    "g(2);",
  ]);
  const { words } = drawn(OPTIONS, text);
  for (const w of text.match(/\w+/g)!) expect(words).toContain(w);
});

test("a program that parses is read as Lezer reads it", () => {
  const programs = fs
    .readFileSync(
      path.join(__dirname, "../../cm6-blocks/e2e/shown/javascript.txt"),
      "utf8"
    )
    .split("\n%%\n");
  for (const p of programs)
    expect(treeOf(javascriptParser, p)).toBe(treeOf(lezerParser, p));
});

test("with JSX or TypeScript switched on it mends with them too", () => {
  for (const [dialect, text] of [
    ["jsx", ">>> 3;"],
    ["jsx", "x = <a>b</a>;"],
    ["ts", "let f = <T(a: T) => a;"],
    ["ts jsx", "x = <a>{b</a>; let y: A<B;"],
  ])
    expect(treeOf(javascriptParser.configure({ dialect }), text)).toBe(
      treeOf(lezerParser.configure({ dialect }), text)
    );
});
