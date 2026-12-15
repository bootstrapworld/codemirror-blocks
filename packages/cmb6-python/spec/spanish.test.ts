/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { pythonEs, pythonParser, pythonTable } from "../src";

test("python in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "def f(x):\n    return x\n", {
    parser: pythonParser as never,
    table: withLocales(pythonTable, { es: pythonEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).not.toMatch(/función f/);
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toMatch(/función f/);
  // every row the locale names is a row of the table
  for (const k of Object.keys(pythonEs.nodes ?? {}))
    expect(pythonTable.nodes[k]).toBeDefined();
  ed.destroy();
});
