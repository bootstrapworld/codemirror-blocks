/** @jest-environment jsdom */
import { htmlParser, htmlTable, htmlEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("html: sentences", () => {
  everyBlockHasASentence(htmlTable, htmlEs);
  readsAs(htmlParser, htmlTable, htmlEs, [
    ["<div></div>", "div element", "elemento div"],
    [
      '<p class="a" id="b">x <b>y</b></p>',
      "p element, 2 attributes, 2 children",
      "elemento p, 2 atributos, 2 hijos",
    ],
    ["<br>", "empty br element", "elemento vacío br"],
    [
      "<input disabled>",
      "empty input element, 1 attribute",
      "elemento vacío input, 1 atributo",
    ],
  ]);
});
