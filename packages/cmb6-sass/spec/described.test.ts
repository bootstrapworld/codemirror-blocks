/** @jest-environment jsdom */
import { sassParser, sassTable, sassEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("sass: sentences", () => {
  everyBlockHasASentence(sassTable, sassEs);
  readsAs(sassParser, sassTable, sassEs, [
    ["$x: 1px;", "set $x to 1px", "poner $x en 1px"],
    ["a { color: red }", "style a with 1 item", "estilo de a con 1 elemento"],
    [
      "@mixin m($a, $b: 1) { }",
      "mixin m with 2 parameters: 0 items",
      "mixin m con 2 parámetros: 0 elementos",
    ],
    ["@include m;", "include m", "incluir m"],
    [
      "@include m(1, 2) { a: b }",
      "include m with 1, 2, around 1 item",
      "incluir m con 1, 2, alrededor de 1 elemento",
    ],
    [
      "@if $a > 1 { } @else { b { } }",
      "if $a > 1: 0 items, else: 1 item",
      "si $a > 1: 0 elementos, si no: 1 elemento",
    ],
    [
      "@each $k, $v in $m { a { } }",
      "for each $k and $v in $m: 1 item",
      "para cada $k y $v en $m: 1 elemento",
    ],
    [
      "@for $i from 1 through 3 { }",
      "for $i from 1 to 3: 0 items",
      "para $i desde 1 hasta 3: 0 elementos",
    ],
    ['@use "a" as b;', 'use "a" as b', 'usar "a" como b'],
    ["@extend %a !optional;", "extend %a !optional", "extender %a !optional"],
    ["@return 1;", "return 1", "devolver 1"],
  ]);
});
