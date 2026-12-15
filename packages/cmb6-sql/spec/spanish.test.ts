/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { sqlEs, sqlParser, sqlTable } from "../src";

test("sql in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "SELECT a FROM t;\n", {
    parser: sqlParser as never,
    table: withLocales(sqlTable, { es: sqlEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("query: select a, from t");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("consulta: seleccionar a, de t");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(sqlEs.nodes ?? {}).sort()).toEqual(
    Object.keys(sqlTable.nodes).sort()
  );
  ed.destroy();
});
