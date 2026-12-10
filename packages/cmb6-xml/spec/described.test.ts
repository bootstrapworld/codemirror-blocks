/** @jest-environment jsdom */
import { xmlParser, xmlTable, xmlEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("xml: sentences", () => {
  everyBlockHasASentence(xmlTable, xmlEs);
  readsAs(xmlParser, xmlTable, xmlEs, [
    ["<a></a>", "a element", "elemento a"],
    [
      '<p class="a" id="b">x <b>y</b></p>',
      "p element, 2 attributes, 2 children",
      "elemento p, 2 atributos, 2 hijos",
    ],
    ["<br/>", "empty br element", "elemento vacío br"],
  ]);
});
