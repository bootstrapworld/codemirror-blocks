/** @jest-environment jsdom */
import { yamlParser, yamlTable, yamlEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("yaml: sentences", () => {
  everyBlockHasASentence(yamlTable, yamlEs);
  readsAs(yamlParser, yamlTable, yamlEs, [
    ["a: 1", "a: 1, a number", "a: 1, número"],
    ["a:\n  b: 1\n  c: 2", "a: mapping of 2 pairs", "a: mapa de 2 pares"],
    ["a: [x]", "a: list of 1 item", "a: lista de 1 elemento"],
    ["- x", "item x, a text", "elemento x, texto"],
    ["a: &b\n  - 1", "a: &b list of 1 item", "a: &b lista de 1 elemento"],
    ["---", "---, a document start", "---, inicio de documento"],
  ]);
});
