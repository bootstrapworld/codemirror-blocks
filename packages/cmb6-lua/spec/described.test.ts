/** @jest-environment jsdom */
import { luaParser, luaTable, luaEs } from "../src";
import {
  everyBlockHasASentence,
  readsAs,
} from "../../cm6-blocks/spec/language-checks";

describe("lua: sentences", () => {
  everyBlockHasASentence(luaTable, luaEs);
  readsAs(luaParser, luaTable, luaEs, [
    ["local x = 1", "local x, set to 1", "local x, con valor 1"],
    ["a = b", "set a to b", "asignar b a a"],
    ["a += 1", "a += 1", "a += 1"],
    [
      "function f(a) end",
      "function f with 1 parameter",
      "función f con 1 parámetro",
    ],
    ["while x do end", "while x: 0 statements", "mientras x: 0 instrucciones"],
    [
      "game:GetService('Players')",
      "call to GetService of game with 1 argument",
      "llamada a GetService de game con 1 argumento",
    ],
    ["return 1", "return 1", "devolver 1"],
    [
      "for i = 1, 3 do end",
      "for i from 1 to 3: 0 statements",
      "para i desde 1 hasta 3: 0 instrucciones",
    ],
  ]);
});
