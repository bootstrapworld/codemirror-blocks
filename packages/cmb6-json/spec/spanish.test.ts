/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { jsonEs, jsonParser, jsonTable } from "../src";

test("json in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, '{\n  "a": [1]\n}\n', {
    parser: jsonParser as never,
    table: withLocales(jsonTable, { es: jsonEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  const property = (): string =>
    ed.language.describe(ed.roots()[0].slots[0].nodes[0]);
  expect(property()).toBe('"a": array of 1 item');
  expect(said()).toBe("object with 1 property");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("objeto con 1 propiedad");
  expect(property()).toBe('"a": arreglo de 1 elemento');
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(jsonEs.nodes ?? {}).sort()).toEqual(
    Object.keys(jsonTable.nodes).sort()
  );
  ed.destroy();
});
