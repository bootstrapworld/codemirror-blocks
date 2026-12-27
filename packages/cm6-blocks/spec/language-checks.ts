// What the tests of every language package check about its sentences.
import {
  lezerLanguage,
  localized,
  withLocales,
  type BlockTable,
  type Locale,
} from "../src/language/lezer";

/** every block with parts has a sentence of its own, in English and in Spanish: without one it is read as its label and "N slotName",
 * with the slot's English name in any language */
export function everyBlockHasASentence(table: BlockTable, es: Locale): void {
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
          if (![...slots, "value", "keyword", "words"].includes(part))
            bad.push(`${name}: no part ${part}`);
      }
      expect(bad).toEqual([]);
    }
  );
}

/** the sentences said of the first block of `code`: [code, English, Spanish]. No comma between words that follow one another, no
 * semicolon or space left over, and the words the blocks leave out */
export function readsAs(
  parser: unknown,
  table: BlockTable,
  es: Locale,
  cases: [string, string, string][]
): void {
  test.each(cases)("%j", (code, en, spanish) => {
    const said = ["en", "es"].map((l) => {
      const language = lezerLanguage(
        parser as never,
        localized(withLocales(table, { es }), l)
      );
      let node = language.parse(code)[0];
      // (the readout of a statement is that of what is in it)
      while (node.kind === "statement") node = node.slots[0].nodes[0];
      return language.describe(node);
    });
    expect(said).toEqual([en, spanish]);
  });
}
