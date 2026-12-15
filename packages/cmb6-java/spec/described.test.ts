/** @jest-environment jsdom */
import { javaParser, javaTable, javaEs } from "../src";
import {
  lezerLanguage,
  localized,
  withLocales,
} from "../../cm6-blocks/src/language/lezer";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("java: sentences", () => {
  everyBlockHasASentence(javaTable, javaEs);
  readsAs(javaParser, javaTable, javaEs, [
    ["int x = 1;", "declare int x, set to 1", "declarar int x, con valor 1"],
    ["a = b;", "set a to b", "asignar b a a"],
    ["a += 2;", "a += 2", "a += 2"],
    ["i++;", "i ++", "i ++"],
    [
      "for (String s : v) {}",
      "for each String s in v: 0 statements",
      "para cada String s en v: 0 instrucciones",
    ],
    ["if (x > 0) {}", "if x > 0", "si x > 0"],
    ["while (a) b();", "while a", "mientras a"],
    ["switch (x) {}", "switch on x: 0 items", "según x: 0 elementos"],
    [
      "System.out.println(x);",
      "call to println on System.out with 1 argument",
      "llamada a println en System.out con 1 argumento",
    ],
    [
      "new ArrayList<>();",
      "new ArrayList<> with 0 arguments",
      "nuevo ArrayList<> con 0 argumentos",
    ],
    [
      "class A extends B {}",
      "class A, extends B: 0 members",
      "clase A, extiende B: 0 miembros",
    ],
    ["return;", "return", "devolver"],
    ["x = a[0];", "set x to a[0]", "asignar a[0] a x"],
  ]);
});

test("java: what a class holds", () => {
  const code = "class C { private String name; int f(int a) { return a; } }";
  const said = ["en", "es"].map((l) => {
    const language = lezerLanguage(
      javaParser as never,
      localized(withLocales(javaTable, { es: javaEs }), l)
    );
    const body = language.parse(code)[0].slots.find((s) => s.name === "body")!;
    return body.nodes[0].slots[0].nodes.map((n) => language.describe(n));
  });
  expect(said).toEqual([
    ["private field String name", "method f with 1 parameter, returning int"],
    ["private campo String name", "método f con 1 parámetro, que devuelve int"],
  ]);
});
