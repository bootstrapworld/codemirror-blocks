/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { wastEs, wastParser, wastTable } from "../src";

test("wast in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "(global $x i32 (i32.const 1))\n", {
    parser: wastParser as never,
    table: withLocales(wastTable, { es: wastEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string => ed.language.describe(ed.roots()[0]);
  expect(said()).toBe("global variable $x, i32, set to (i32.const 1)");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("variable global $x, i32, con valor (i32.const 1)");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(wastEs.nodes ?? {}).sort()).toEqual(
    Object.keys(wastTable.nodes).sort()
  );
  ed.destroy();
});
