/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { yamlEs, yamlParser, yamlTable } from "../src";

test("yaml in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "a:\n  - 1\n", {
    parser: yamlParser as never,
    table: withLocales(yamlTable, { es: yamlEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("a: list of 1 item");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("a: lista de 1 elemento");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(yamlEs.nodes ?? {}).sort()).toEqual(
    Object.keys(yamlTable.nodes).sort()
  );
  ed.destroy();
});
