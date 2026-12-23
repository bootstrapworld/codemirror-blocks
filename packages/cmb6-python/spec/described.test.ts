/** @jest-environment jsdom */
import { pythonParser, pythonTable, pythonEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("python: sentences", () => {
  everyBlockHasASentence(pythonTable, pythonEs);
  readsAs(pythonParser, pythonTable, pythonEs, [
    ["x not in y", "x not in y", "x not in y"],
    ["x = y = 5", "set x and y to 5", "asignar 5 a x y y"],
    ["a, b = c = d", "set a, b and c to d", "asignar d a a, b y c"],
    [
      "with a as b, c as d:\n    pass\n",
      "with a as b, c as d: 1 statement",
      "con a as b, c as d: 1 instrucción",
    ],
    ["raise E from x", "raise E from x", "lanzar E from x"],
    [
      "a if c else d",
      "conditional: a if c else d",
      "condicional: a if c else d",
    ],
    ["import a as b", "import a as b", "importar a as b"],
    ["await q", "await q", "esperar q"],
    ["{1, 2}", "set of 2 items", "conjunto de 2 elementos"],
    [
      "{k: v for k, v in z}",
      "dictionary comprehension with 5 parts",
      "diccionario por comprensión con 5 partes",
    ],
    [
      "(a for a in b)",
      "generator expression with 3 parts",
      "expresión generadora con 3 partes",
    ],
    ["(n := 10)", "set n to 10", "asignar 10 a n"],
    ["yield from x", "yield from x", "producir desde x"],
    ["a[1:2]", "a at 1 colon 2", "a en 1 dos puntos 2"],
    ["a[::2]", "a at colon colon 2", "a en dos puntos dos puntos 2"],
    ["a[1:2, 3]", "a at 1 colon 2, 3", "a en 1 dos puntos 2, 3"],
    ["a[i]", "a at i", "a en la posición i"],
  ]);
});
