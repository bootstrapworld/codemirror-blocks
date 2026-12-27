/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { sassEs, sassParser, sassTable } from "../src";

test("sass in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "$x: 1;\n", {
    parser: sassParser as never,
    table: withLocales(sassTable, { es: sassEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("set $x to 1");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("poner $x en 1");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(sassEs.nodes ?? {}).sort()).toEqual(
    Object.keys(sassTable.nodes).sort()
  );
  ed.destroy();
});
