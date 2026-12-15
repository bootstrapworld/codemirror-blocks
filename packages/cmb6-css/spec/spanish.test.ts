/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { withLocales } from "../../cm6-blocks/src/language/lezer";
import { spanishEditor } from "../../cm6-blocks/src/feedback/locales/es";
import { cssEs, cssParser, cssTable } from "../src";

test("css in Spanish says its blocks in Spanish", () => {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const ed = createBlockEditor(parent, "a {\n  margin: 0 auto;\n}\n", {
    parser: cssParser as never,
    table: withLocales(cssTable, { es: cssEs }),
    editorLocales: { es: spanishEditor },
  });
  const said = (): string =>
    ed.language.describe(ed.roots()[0].slots[1].nodes[0]);
  expect(said()).toBe("set margin to 0 auto");
  expect(ed.setLocale("es")).toBe(true);
  expect(said()).toBe("poner margin en 0 auto");
  // every row the locale names is a row of the table, and every row of the table is named
  expect(Object.keys(cssEs.nodes ?? {}).sort()).toEqual(
    Object.keys(cssTable.nodes).sort()
  );
  ed.destroy();
});
