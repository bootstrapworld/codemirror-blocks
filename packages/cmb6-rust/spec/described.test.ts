/** @jest-environment jsdom */
import { rustParser, rustTable, rustEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("rust: sentences", () => {
  everyBlockHasASentence(rustTable, rustEs);
  readsAs(rustParser, rustTable, rustEs, [
    ["let mut x = 1;", "mutable let x, set to 1", "let mutable x, con valor 1"],
    ["let x: i32;", "let x, a i32", "let x, de tipo i32"],
    [
      "fn f(a: u8) -> u8 {}",
      "function f with 1 parameter, returning u8",
      "función f con 1 parámetro, que devuelve u8",
    ],
    ["a = b;", "set a to b", "asignar b a a"],
    [
      "for x in v {}",
      "for each x in v: 0 statements",
      "para cada x en v: 0 instrucciones",
    ],
    ["match x { A => 1, }", "match x: 1 arm", "comparar x: 1 caso"],
    [
      "struct P { x: i32 }",
      "struct P with 1 field",
      "estructura P con 1 campo",
    ],
    [
      'println!("a");',
      "macro println with 1 argument",
      "macro println con 1 argumento",
    ],
    [
      "#[test]\nfn f() {}",
      "function f with 0 parameters, with 1 attribute",
      "función f con 0 parámetros, con 1 atributo",
    ],
    ["x.await;", "await x", "esperar x"],
    ["f()?;", "try f()", "probar f()"],
  ]);
});
