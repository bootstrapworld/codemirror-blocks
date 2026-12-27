/** @jest-environment jsdom */
import { phpParser, phpTable, phpEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("php: sentences", () => {
  everyBlockHasASentence(phpTable, phpEs);
  readsAs(phpParser, phpTable, phpEs, [
    ["$x = 1;", "set $x to 1", "asignar 1 a $x"],
    ["echo $a, 2;", "echo $a, 2", "mostrar $a, 2"],
    [
      "function f(int $a): string { return $a; }",
      "function f with 1 parameter, returning string",
      "función f con 1 parámetro, que devuelve string",
    ],
    [
      "abstract class A extends B implements C { }",
      "abstract class A, extending B, as C: 0 members",
      "abstract clase A, extiende B, como C: 0 miembros",
    ],
    [
      "foreach ($a as $b) { f(); }",
      "for each $b of $a: 1 statement",
      "para cada $b de $a: 1 instrucción",
    ],
    [
      "if ($a) { } elseif ($b) { } else { }",
      "if $a, else if $b: 0 statements, else: 0 statements",
      "si $a, si no, si $b: 0 instrucciones, si no: 0 instrucciones",
    ],
    ["$a?->b;", "b of $a, if there is one", "b de $a, si existe"],
    [
      "$a->b(1);",
      "call to $a->b with 1 argument",
      "llamada a $a->b con 1 argumento",
    ],
    [
      "try { } catch (E $e) { }",
      "try: 0 statements, 1 handler",
      "intentar: 0 instrucciones, 1 manejador",
    ],
    ["use A\\B as C;", "use A\\B as C", "usar A\\B as C"],
    [
      "<?php ?><b><?= $x ?></b>",
      "page text: 3 pieces",
      "texto de la página: 3 partes",
    ],
  ]);
});
