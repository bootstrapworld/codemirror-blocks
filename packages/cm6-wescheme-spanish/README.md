# @bootstrapworld/cm6-wescheme-spanish

WeScheme in Spanish, for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/): the same
reader, blocks and templates as [`cm6-wescheme`](../cm6-wescheme/), with the
table's words in Spanish: what each block is called, what a screen reader says of
it ("f: definición de función con 2 argumentos: x y y"), and the explanation of a
syntax error ("lectura: se esperaba un ) para cerrar (").

```ts
import { createLezerBlockEditor } from "@bootstrapworld/cm6-blocks";
import { weschemeParser } from "@bootstrapworld/cm6-wescheme";
import { weschemeLocalizedTable } from "@bootstrapworld/cm6-wescheme-spanish";

const ed = createLezerBlockEditor(parent, "(define (f x) x)\n", {
  parser: weschemeParser as never,
  table: weschemeLocalizedTable, // WeScheme with the locale `es` added
  locale: "es", // or leave it out for English, and switch with ed.setLocale("es")
});
ed.locales(); // [{ code: "en", name: "English" }, { code: "es", name: "Español" }]
```

Spanish is a `Locale` (`spanish`), a translation pack for the table of WeScheme, not a
language of its own: `withLocales(weschemeTable, { es: spanish })` adds it to any
table that is built on WeScheme's. `weschemeSpanishTable` is the same table that
starts in Spanish when no `locale` is given.

The locale gives `label` and `describe` of the rows, the table's `words` (the joiner
"y", what an unparsed block is called) and the `explain` rule; the English table is
not changed. The Spanish of an error is made from the
English sentence of the reader, so a new reader error needs a line in
`explainWeschemeEs`.

What the editor says is in Spanish too, through the table's `messages`
(`spanishMessages`): the announcements for a screen reader ("se cambió a 9",
"DESHECHO: ...", "Movido hacia arriba"), the program summary ("En el nivel
superior, este programa contiene 2 llamada y 1 definición de valor."), and the
refusals. A test checks that every English sentence in the dictionary is still
one the editor says.

Not translated: the visible labels of the toolbar, the help and search dialogs,
and the `aria-label`s of the editor's own controls (they are not announcements).
