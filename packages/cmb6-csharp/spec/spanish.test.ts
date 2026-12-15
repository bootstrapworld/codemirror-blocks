/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { csharpEs, csharpParser, csharpTable } from "../src";

test("C# in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "int x = 1;\n", {
    parser: csharpParser as never,
    table: withLocales(csharpTable, { es: csharpEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("declare int x, set to 1");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("declarar int x, con valor 1");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(csharpEs.nodes ?? {}).sort()).toEqual(
    Object.keys(csharpTable.nodes).sort()
  );
  ed.destroy();
});
