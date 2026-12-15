/** @jest-environment jsdom */
import { csharpParser, csharpTable, csharpEs } from "../src";
import {
  lezerLanguage,
  localized,
  withLocales,
} from "../../cm6-blocks/src/language/lezer";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("C#: sentences", () => {
  everyBlockHasASentence(csharpTable, csharpEs);
  readsAs(csharpParser, csharpTable, csharpEs, [
    ["int x = 1;", "declare int x, set to 1", "declarar int x, con valor 1"],
    ["a = b;", "set a to b", "asignar b a a"],
    ["a += 2;", "a += 2", "a += 2"],
    ["i++;", "i ++", "i ++"],
    [
      "foreach (var s in v) {}",
      "for each var s in v: 0 statements",
      "para cada var s en v: 0 instrucciones",
    ],
    ["if (x > 0) {}", "if x > 0", "si x > 0"],
    ["while (a) B();", "while a", "mientras a"],
    ["switch (x) {}", "switch on x: 0 items", "según x: 0 elementos"],
    [
      "Debug.Log(x);",
      "call to Log on Debug with 1 argument",
      "llamada a Log en Debug con 1 argumento",
    ],
    [
      "new List<int>();",
      "new object List<int> with 0 arguments",
      "objeto nuevo List<int> con 0 argumentos",
    ],
    [
      "class A : B {}",
      "class A, based on B: 0 members",
      "clase A, basado en B: 0 miembros",
    ],
    ["return;", "return", "devolver"],
    ["x = a[0];", "set x to a[0]", "asignar a[0] a x"],
    ["yield return null;", "yield return null", "entregar null"],
    [
      "x = o is not null;",
      "set x to o is not null",
      "asignar o is not null a x",
    ],
    ["using UnityEngine;", "using UnityEngine", "usar UnityEngine"],
  ]);
});

test("C#: what a class holds", () => {
  const code =
    "class C { public int Score { get; private set; } int F(int a) { return a; } }";
  const said = ["en", "es"].map((l) => {
    const language = lezerLanguage(
      csharpParser as never,
      localized(withLocales(csharpTable, { es: csharpEs }), l)
    );
    const body = language.parse(code)[0].slots.find((s) => s.name === "body")!;
    return body.nodes[0].slots[0].nodes.map((n) => language.describe(n));
  });
  expect(said).toEqual([
    [
      "public property int Score, with 2 accessors",
      "method F with 1 parameter, returning int",
    ],
    [
      "public propiedad int Score, con 2 accesores",
      "método F con 1 parámetro, que devuelve int",
    ],
  ]);
});
