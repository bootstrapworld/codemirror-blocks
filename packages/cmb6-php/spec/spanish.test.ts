/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { phpEs, phpParser, phpTable } from "../src";

test("php in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "<?php\n$x = 1;\n", {
    parser: phpParser as never,
    table: withLocales(phpTable, { es: phpEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("set $x to 1");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("asignar 1 a $x");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(phpEs.nodes ?? {}).sort()).toEqual(
    Object.keys(phpTable.nodes).sort()
  );
  ed.destroy();
});
