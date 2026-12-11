/** @jest-environment jsdom */
import { goParser, goTable, goEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("go: sentences", () => {
  everyBlockHasASentence(goTable, goEs);
  readsAs(goParser, goTable, goEs, [
    [
      "var x int = 1",
      "variable x, a int, set to 1",
      "variable x, de tipo int, con valor 1",
    ],
    ["x := 1", "new x, set to 1", "nuevo x, con valor 1"],
    ["a = b", "set a to b", "asignar b a a"],
    ["ch <- 1", "send 1 to ch", "enviar 1 a ch"],
    [
      "func f(a int) int {}",
      "function f with 1 parameter, returning int",
      "función f con 1 parámetro, que devuelve int",
    ],
    ["for {}", "loop: 0 statements", "bucle: 0 instrucciones"],
    [
      "type P struct {\n\tx int\n}",
      "type P: struct with 1 field",
      "tipo P: estructura con 1 campo",
    ],
    [
      "go f()",
      "start a goroutine: call to f with 0 arguments",
      "iniciar una gorrutina: llamada a f con 0 argumentos",
    ],
    ["switch x {\n}", "switch on x: 0 items", "según x: 0 elementos"],
    ['import "fmt"', 'import "fmt"', 'importar "fmt"'],
  ]);
});
