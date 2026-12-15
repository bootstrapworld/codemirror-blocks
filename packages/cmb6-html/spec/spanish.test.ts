/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { htmlEs, htmlParser, htmlTable } from "../src";

test("HTML in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "<p>x</p>\n", {
    parser: htmlParser as never,
    table: withLocales(htmlTable, { es: htmlEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).not.toMatch(/elemento p/);
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toMatch(/elemento p/);
  // every row the locale names is a row of the table
  for (const k of Object.keys(htmlEs.nodes ?? {}))
    expect(htmlTable.nodes[k]).toBeDefined();
  ed.destroy();
});
