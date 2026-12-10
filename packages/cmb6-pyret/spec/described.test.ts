/** @jest-environment jsdom */
import { pyretParser, pyretTable, pyretEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("pyret: sentences", () => {
  everyBlockHasASentence(pyretTable, pyretEs);
  readsAs(pyretParser, pyretTable, pyretEs, [
    ["(1 + 2) * 3", "(1 + 2) * 3", "(1 + 2) * 3"],
    [
      "1 is%(f) 1",
      "test that 1 is within f 1",
      "probar que 1 is dentro de f 1",
    ],
  ]);
});
