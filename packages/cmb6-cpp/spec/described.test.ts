/** @jest-environment jsdom */
import { cppParser, cppTable, cppEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("C++: sentences", () => {
  everyBlockHasASentence(cppTable, cppEs);
  readsAs(cppParser, cppTable, cppEs, [
    [
      "int x = 1;",
      "variable x, a int, set to 1",
      "variable x, de tipo int, con valor 1",
    ],
    ["double d;", "variable d, a double", "variable d, de tipo double"],
    ["int a, b;", "2 variables of type int", "2 variables de tipo int"],
    [
      "int f(int a) {}",
      "function f with 1 parameter, returning int",
      "función f con 1 parámetro, que devuelve int",
    ],
    [
      "int& f();",
      "function declaration f with 0 parameters, returning a reference to int",
      "declaración de función f con 0 parámetros, que devuelve una referencia a int",
    ],
    ["a = b;", "set a to b", "asignar b a a"],
    [
      "for (auto x : v) {}",
      "for each x in v: 0 statements",
      "para cada x en v: 0 instrucciones",
    ],
    [
      "for (i = 0; i < 3; i++) {}",
      "for loop over i = 0, i < 3, i++: 0 statements",
      "bucle for sobre i = 0, i < 3, i++: 0 instrucciones",
    ],
    [
      "switch (x) { case 1: break; }",
      "switch on x: 1 statement",
      "según x: 1 instrucción",
    ],
    [
      "struct P { int x; };",
      "struct P with 1 member",
      "estructura P con 1 miembro",
    ],
    [
      'cout << "a" << x;',
      "write to cout: 2 values",
      "escribir en cout: 2 valores",
    ],
    [
      "std::cin >> x;",
      "read from std::cin: 1 value",
      "leer de std::cin: 1 valor",
    ],
    ["p->x;", "x through p", "x a través de p"],
    ["#include <iostream>", "include <iostream>", "incluir <iostream>"],
    ["#define N 10", "define N as 10", "definir N como 10"],
  ]);
});
