/** @jest-environment jsdom */
import {
  weschemeSpanish6,
  weschemeSpanishParser,
  weschemeSpanishTable,
} from "../src";
import { wescheme6, weschemeTable } from "@bootstrapworld/cm6-wescheme";
import {
  createLezerBlockEditor,
  explainError,
  type BNode,
} from "@bootstrapworld/cm6-blocks";

const say = (text: string): string[] =>
  weschemeSpanish6.parse(text).map((n) => weschemeSpanish6.describe(n));
const shape = (n: BNode): string =>
  n.kind +
  (n.value !== undefined ? `:${n.value}` : "") +
  (n.slots.length
    ? `{${n.slots.map((s) => s.nodes.map(shape).join(" ")).join("|")}}`
    : "");

describe("WeScheme in Spanish", () => {
  test("it reads exactly what WeScheme reads", () => {
    const text =
      '(define (f x) (if (< x 1) "a" (* x (f (- x 1)))))\n(cond [(> 1 2) 3] [else 4])\n(let ([a 1]) a)\n\'(1 2) ; hola\n';
    expect(weschemeSpanish6.parse(text).map(shape)).toEqual(
      wescheme6.parse(text).map(shape)
    );
  });

  test("what a screen reader says is in Spanish", () => {
    expect(say("(define (f x y) x)")).toEqual([
      "f: definición de función con 2 argumentos: x y y",
    ]);
    expect(say("(define x 5)")).toEqual(["x: definición de valor"]);
    expect(say("(if a b c)")).toEqual(["si a, entonces b, si no c"]);
    expect(say("(f 1 2)")).toEqual(["una expresión f con 2 entradas"]);
    expect(say("(f 1)")).toEqual(["una expresión f con 1 entrada"]);
    expect(say("5")).toEqual(["5, número"]);
    expect(say("(cond [a 1] [b 2])")[0]).toBe("cond con 2 cláusulas");
    expect(say("(define (f x y z) x)")[0]).toBe(
      "f: definición de función con 3 argumentos: x, y y z"
    );
  });

  test("the English table is untouched", () => {
    expect(weschemeTable.words).toBeUndefined();
    expect(wescheme6.describe(wescheme6.parse("(define (f x y z) x)")[0])).toBe(
      "f: function definition with 3 arguments: x, y and z"
    );
  });

  test("the errors are in Spanish, and WeScheme's stay English", () => {
    const er = (t: string, table = weschemeSpanishTable) =>
      weschemeSpanish6
        .parse(t)
        .flatMap((n) =>
          n.kind === "error" ? [explainError(table, t, n) ?? ""] : []
        )[0] ?? "";
    expect(er("(define x")).toMatch(
      /^lectura: se esperaba un \) para cerrar \(/
    );
    expect(er('"abc')).toBe(`lectura: se esperaba una comilla de cierre '"'`);
    expect(er("(a]")).toMatch(
      /se esperaba un \) para cerrar \(, pero se encontró un \]/
    );
    expect(er("(define x", weschemeTable)).toMatch(/^read: expected a \)/);
  });

  test("an editor mounts, and says it in Spanish", () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const ed = createLezerBlockEditor(parent, "(define (f x) x)\n", {
      parser: weschemeSpanishParser as never,
      table: weschemeSpanishTable,
    });
    expect(ed.language.describe(ed.roots()[0])).toBe(
      "f: definición de función con 1 argumento: x"
    );
    ed.destroy?.();
  });
});
