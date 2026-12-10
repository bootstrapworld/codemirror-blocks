// Every block with parts has a sentence of its own, in English and in Spanish: without one it is read as its label and "N slotName",
// with the slot's English name in any language.
import { localized, withLocales, type BlockTable } from "../src/lezer";
import { schemeTable } from "../src/lang-scheme";
import { javascriptTable } from "../src/lang-javascript";
import { pythonTable } from "../src/lang-python";
import { schemeEs } from "../src/locales/scheme-es";
import { javascriptEs } from "../src/locales/javascript-es";
import { pythonEs } from "../src/locales/python-es";
import { weschemeEs, weschemeTable } from "../../cmb6-wescheme/src";
import { pyretEs, pyretTable } from "../../cmb6-pyret/src";

describe.each([
  ["scheme", schemeTable, schemeEs],
  ["wescheme", weschemeTable, weschemeEs],
  ["javascript", javascriptTable, javascriptEs],
  ["python", pythonTable, pythonEs],
  ["pyret", pyretTable, pyretEs],
])("%s", (_, table: BlockTable, es) => {
  test.each(["en", "es"])(
    "every block with parts has a sentence (%s)",
    (code) => {
      const { nodes } = localized(withLocales(table, { es }), code);
      const bad: string[] = [];
      for (const [name, row] of Object.entries(nodes)) {
        const slots = row.slots?.map((s) => s.name) ?? [];
        if (slots.length && !row.describe) bad.push(`${name}: no sentence`);
        // (and a sentence names only parts the block has)
        for (const [, , part] of (row.describe ?? "").matchAll(
          /(\$\{|\[\?)(\w+)/g
        ))
          if (![...slots, "value", "keyword"].includes(part))
            bad.push(`${name}: no part ${part}`);
      }
      expect(bad).toEqual([]);
    }
  );
});
