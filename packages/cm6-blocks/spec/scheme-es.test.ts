/** @jest-environment jsdom */
import { createBlockEditor } from "../src/lezer-view";
import { withLocales } from "../src/lezer";
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";
import { schemeEs } from "@bootstrapworld/cmb6-scheme";
import { spanishEditor } from "../src/locales/es";

test("Scheme in Spanish: a function definition is said in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "(define (f x) (if x 1 2))", {
    parser: schemeParser as never,
    table: withLocales(schemeTable, { es: schemeEs }),
    editorLocales: { es: spanishEditor },
  });
  expect(ed.language.describe(ed.roots()[0])).toMatch(/function definition/);
  expect(ed.setLocale("es")).toBe(true);
  expect(ed.language.describe(ed.roots()[0])).toMatch(/definición de función/);
  expect(ed.renderer.element(ed.roots()[0]).getAttribute("aria-label")).toMatch(
    /definición de función/
  );
  ed.destroy();
});

import {
  javascriptParser,
  javascriptTable,
} from "@bootstrapworld/cmb6-javascript";
import { pythonParser, pythonTable } from "@bootstrapworld/cmb6-python";
import { javascriptEs } from "@bootstrapworld/cmb6-javascript";
import { pythonEs } from "@bootstrapworld/cmb6-python";
import { pyretEs, pyretParser, pyretTable } from "@bootstrapworld/cmb6-pyret";

test.each([
  [
    "javascript",
    javascriptParser,
    javascriptTable,
    javascriptEs,
    "function f(x) { return x; }",
    /función f/,
  ],
  [
    "python",
    pythonParser,
    pythonTable,
    pythonEs,
    "def f(x):\n    return x\n",
    /función f/,
  ],
  [
    "pyret",
    pyretParser,
    pyretTable,
    pyretEs,
    "fun f(x :: Number): x end",
    /función f/,
  ],
])(
  "%s in Spanish says its blocks in Spanish",
  (_n, parser, table, es, text, want) => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const ed = createBlockEditor(parent, text, {
      parser: parser as never,
      table: withLocales(table, { es }),
      editorLocales: { es: spanishEditor },
    });
    const said = (): string => ed.language.describe(ed.roots()[0]);
    expect(said()).not.toMatch(want);
    expect(ed.setLocale("es")).toBe(true);
    expect(said()).toMatch(want);
    // every row the locale names is a row of the table
    for (const k of Object.keys(es.nodes ?? {}))
      expect(table.nodes[k]).toBeDefined();
    ed.destroy();
  }
);
