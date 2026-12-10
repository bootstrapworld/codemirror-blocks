// Every block with parts has a sentence of its own, in English and in Spanish: without one it is read as its label and "N slotName",
// with the slot's English name in any language.
import {
  lezerLanguage,
  localized,
  withLocales,
  type BlockTable,
} from "../src/lezer";
import { parser as jsParser } from "@lezer/javascript";
import { parser as pyParser } from "@lezer/python";
import { schemeTable } from "../src/lang-scheme";
import { javascriptTable } from "../src/lang-javascript";
import { pythonTable } from "../src/lang-python";
import { schemeEs } from "../src/locales/scheme-es";
import { javascriptEs } from "../src/locales/javascript-es";
import { pythonEs } from "../src/locales/python-es";
import { weschemeEs, weschemeTable } from "../../cmb6-wescheme/src";
import { pyretEs, pyretParser, pyretTable } from "../../cmb6-pyret/src";

describe.each([
  ["scheme", schemeTable, schemeEs],
  ["wescheme", weschemeTable, weschemeEs],
  ["javascript", javascriptTable, javascriptEs],
  ["python", pythonTable, pythonEs],
  ["pyret", pyretTable, pyretEs],
])("%s", (_, table: BlockTable, es) => {
  test.each(["en", "es"])(
    "every block with parts has a sentence (%s)",
    (code) => {
      const { nodes } = localized(withLocales(table, { es }), code);
      const bad: string[] = [];
      for (const [name, row] of Object.entries(nodes)) {
        const slots = row.slots?.map((s) => s.name) ?? [];
        if (slots.length && !row.describe) bad.push(`${name}: no sentence`);
        // (and a sentence names only parts the block has)
        for (const [, , part] of (row.describe ?? "").matchAll(
          /(\$\{|\[\?)(\w+)/g
        ))
          if (![...slots, "value", "keyword"].includes(part))
            bad.push(`${name}: no part ${part}`);
      }
      expect(bad).toEqual([]);
    }
  );
});

// no comma between words that follow one another, no semicolon or space left over, and the words the blocks leave out
test.each([
  ["javascript", "i < 3", "i < 3", "i < 3"],
  [
    "javascript",
    "for (let i = 0; i < 3; i++) {}",
    "for loop over let i = 0, i < 3, i++: 0 statements",
    "bucle for sobre let i = 0, i < 3, i++: 0 instrucciones",
  ],
  [
    "javascript",
    "for (;;) {}",
    "for loop: 0 statements",
    "bucle for: 0 instrucciones",
  ],
  ["python", "x not in y", "x not in y", "x not in y"],
  [
    "python",
    "with a as b, c as d:\n    pass\n",
    "with a as b, c as d: 1 statement",
    "con a as b, c as d: 1 instrucción",
  ],
  ["python", "raise E from x", "raise E from x", "lanzar E from x"],
  [
    "python",
    "a if c else d",
    "conditional: a if c else d",
    "condicional: a if c else d",
  ],
  ["python", "import a as b", "import a as b", "importar a as b"],
  ["pyret", "(1 + 2) * 3", "(1 + 2) * 3", "(1 + 2) * 3"],
  [
    "pyret",
    "1 is%(f) 1",
    "test that 1 is within f 1",
    "probar que 1 is dentro de f 1",
  ],
  ["python", "await q", "await q", "esperar q"],
  ["python", "{1, 2}", "set of 2 items", "conjunto de 2 elementos"],
  [
    "python",
    "{k: v for k, v in z}",
    "dictionary comprehension with 5 parts",
    "diccionario por comprensión con 5 partes",
  ],
  [
    "python",
    "(a for a in b)",
    "generator expression with 3 parts",
    "expresión generadora con 3 partes",
  ],
  ["python", "(n := 10)", "set n to 10", "asignar 10 a n"],
  ["python", "yield from x", "yield from x", "producir desde x"],
  [
    "javascript",
    "function* h() {}",
    "generator function h with 0 parameters",
    "función generadora h con 0 parámetros",
  ],
  ["javascript", "yield* x", "yield all of x", "producir todo de x"],
  ["python", "a[1:2]", "a at 1 colon 2", "a en 1 dos puntos 2"],
  ["python", "a[::2]", "a at colon colon 2", "a en dos puntos dos puntos 2"],
  ["python", "a[1:2, 3]", "a at 1 colon 2, 3", "a en 1 dos puntos 2, 3"],
  ["python", "a[i]", "a at i", "a en la posición i"],
])("%s: %j", (lang, code, en, es) => {
  const [parser, table, locale] = {
    javascript: [jsParser, javascriptTable, javascriptEs] as const,
    python: [pyParser, pythonTable, pythonEs] as const,
    pyret: [pyretParser, pyretTable, pyretEs] as const,
  }[lang as "javascript"];
  const said = ["en", "es"].map((l) => {
    const language = lezerLanguage(
      parser as never,
      localized(withLocales(table, { es: locale }), l)
    );
    let node = language.parse(code)[0];
    // (the readout of a statement is that of what is in it)
    while (node.kind === "statement") node = node.slots[0].nodes[0];
    return language.describe(node);
  });
  expect(said).toEqual([en, es]);
});
