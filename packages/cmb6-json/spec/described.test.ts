/** @jest-environment jsdom */
import { jsonParser, jsonTable, jsonEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("json: sentences", () => {
  everyBlockHasASentence(jsonTable, jsonEs);
  readsAs(jsonParser, jsonTable, jsonEs, [
    ["{}", "object with 0 properties", "objeto con 0 propiedades"],
    ['{"a": 1}', "object with 1 property", "objeto con 1 propiedad"],
    ["[1, 2]", "array of 2 items", "arreglo de 2 elementos"],
  ]);
});
