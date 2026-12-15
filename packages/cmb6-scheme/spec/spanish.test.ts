/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { schemeEs, schemeParser, schemeTable } from "../src";

test("scheme in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "(define (f x) (if x 1 2))", {
    parser: schemeParser as never,
    table: withLocales(schemeTable, { es: schemeEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).not.toMatch(/definición de función/);
  expect(said()).toMatch(/function definition/);
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toMatch(/definición de función/);
  expect(ed.renderer.element(ed.roots()[0]).getAttribute("aria-label")).toMatch(
    /definición de función/
  );
  // every row the locale names is a row of the table
  for (const k of Object.keys(schemeEs.nodes ?? {}))
    expect(schemeTable.nodes[k]).toBeDefined();
  ed.destroy();
});
