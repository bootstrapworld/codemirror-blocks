/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { xmlEs, xmlParser, xmlTable } from "../src";

test("xml in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "<a><b/></a>\n", {
    parser: xmlParser as never,
    table: withLocales(xmlTable, { es: xmlEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("a element, 1 child");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("elemento a, 1 hijo");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(xmlEs.nodes ?? {}).sort()).toEqual(
    Object.keys(xmlTable.nodes).sort()
  );
  ed.destroy();
});
