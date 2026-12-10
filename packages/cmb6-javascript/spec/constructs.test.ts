/** @jest-environment jsdom */
/* Constructs that needed more than a row. Each case: the words that must be drawn, and the oracle. */
import { parser } from "@lezer/javascript";
import { javascriptTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";

const OPTIONS = { parser: parser as never, table: javascriptTable };

test.each<[string, string[]]>([
  ["async function f(a) { return a; }", ["async", "function"]],
  [
    "class C { static m() {} get x() { return 1; } async n() {} }",
    ["static", "get", "async"],
  ],
  ["let f = async (x) => x;", ["async"]],
  ["let h = function k(a) { return a; };", ["function", "k"]],
  ["export default function g() {}", ["export default", "function"]],
  [
    'import a, { b as c, d } from "x";',
    ["import", "a", "{ b as c, d }", "from", '"x"'],
  ],
  ['import * as ns from "y";', ["import", "*", "as", "ns", "from", '"y"']],
  ['import "z";', ["import", '"z"']],
  ['export * from "m";', ["export", "*", "from", '"m"']],
])("%j draws its words", (text, words) => {
  const d = drawn(OPTIONS, text);
  for (const w of words) expect(d.words).toContain(w);
});
