/** @jest-environment jsdom */
import { cssParser, cssTable, cssEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("css: sentences", () => {
  everyBlockHasASentence(cssTable, cssEs);
  readsAs(cssParser, cssTable, cssEs, [
    ["a { color: red }", "style a with 1 item", "estilo de a con 1 elemento"],
    [
      "h1, .b {}",
      "style h1, .b with 0 items",
      "estilo de h1, .b con 0 elementos",
    ],
    [
      "@media print { a {} b {} }",
      "media rule print with 2 items",
      "regla media print con 2 elementos",
    ],
    [
      "@keyframes k { from {} to {} }",
      "animation k with 2 steps",
      "animación k con 2 pasos",
    ],
    ['@import "a.css";', 'import "a.css"', 'importar "a.css"'],
    [
      '@import "a.css" print;',
      'import "a.css" for print',
      'importar "a.css" para print',
    ],
    [
      '@charset "utf-8";',
      'character set "utf-8"',
      'juego de caracteres "utf-8"',
    ],
    [
      "@font-face { a: b }",
      "@font-face rule with 1 item",
      "regla @font-face con 1 elemento",
    ],
  ]);
});
