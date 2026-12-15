/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { goEs, goParser, goTable } from "../src";

test("go in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "x := 1\n", {
    parser: goParser as never,
    table: withLocales(goTable, { es: goEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("new x, set to 1");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("nuevo x, con valor 1");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(goEs.nodes ?? {}).sort()).toEqual(
    Object.keys(goTable.nodes).sort()
  );
  ed.destroy();
});
