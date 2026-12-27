/** @jest-environment jsdom */
import { wastParser, wastTable, wastEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("wast: sentences", () => {
  everyBlockHasASentence(wastTable, wastEs);
  readsAs(wastParser, wastTable, wastEs, [
    [
      "(module (memory 1) (func))",
      "module with 2 parts",
      "módulo con 2 partes",
    ],
    [
      "(func $f (param $x i32) (result i32) local.get $x)",
      "function $f, (param $x i32) and (result i32): 1 instruction",
      "función $f, (param $x i32) y (result i32): 1 instrucción",
    ],
    ["local.get $x", "local.get $x", "local.get $x"],
    ["(memory $m 1 2)", "memory $m, 1 2", "memoria $m, 1 2"],
    [
      "loop $l nop br $l end",
      "loop $l: 2 instructions",
      "bucle $l: 2 instrucciones",
    ],
    [
      "if nop else drop end",
      "if: 1 instruction, else: 1 instruction",
      "si: 1 instrucción, si no: 1 instrucción",
    ],
    [
      '(import "a" "b" (func $f))',
      'import "b" from "a": (func $f)',
      'importar "b" de "a": (func $f)',
    ],
    ["(start $f)", "start with $f", "empezar con $f"],
    ['(register "a" $m)', "register with 2 parts", "register con 2 partes"],
  ]);
});
