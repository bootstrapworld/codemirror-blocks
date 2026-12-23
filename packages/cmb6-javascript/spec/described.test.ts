/** @jest-environment jsdom */
import { javascriptParser, javascriptTable, javascriptEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("javascript: sentences", () => {
  everyBlockHasASentence(javascriptTable, javascriptEs);
  readsAs(javascriptParser, javascriptTable, javascriptEs, [
    ["i < 3", "i < 3", "i < 3"],
    ["let x = 1;", "declare x as 1", "declarar x como 1"],
    [
      "let x = 1, y = 2;",
      "declare x as 1, y as 2",
      "declarar x como 1, y como 2",
    ],
    [
      "for (let i = 0; i < 3; i++) {}",
      "for loop over let i = 0, i < 3, i++: 0 statements",
      "bucle for sobre let i = 0, i < 3, i++: 0 instrucciones",
    ],
    ["for (;;) {}", "for loop: 0 statements", "bucle for: 0 instrucciones"],
    [
      "function* h() {}",
      "generator function h with 0 parameters",
      "función generadora h con 0 parámetros",
    ],
    ["yield* x", "yield all of x", "producir todo de x"],
  ]);
});
