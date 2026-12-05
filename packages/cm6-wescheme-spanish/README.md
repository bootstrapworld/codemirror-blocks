# @bootstrapworld/cm6-wescheme-spanish

WeScheme in Spanish, for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/): the same
reader, blocks and templates as [`cm6-wescheme`](../cm6-wescheme/), with the
table's words in Spanish: what each block is called, what a screen reader says of
it ("f: definición de función con 2 argumentos: x y y"), and the explanation of a
syntax error ("lectura: se esperaba un ) para cerrar (").

```ts
import { createLezerBlockEditor } from "@bootstrapworld/cm6-blocks";
import {
  weschemeSpanishParser,
  weschemeSpanishTable,
} from "@bootstrapworld/cm6-wescheme-spanish";

createLezerBlockEditor(parent, "(define (f x) x)\n", {
  parser: weschemeSpanishParser as never,
  table: weschemeSpanishTable,
});
```

It is a copy of the WeScheme table with `label`, `describe`, the table's `words`
(the joiner "y", what an unparsed block is called) and the `explain` rule replaced;
the English table is not changed. The Spanish of an error is made from the
English sentence of the reader, so a new reader error needs a line in
`explainWeschemeEs`.

Not translated: the editor's own messages (what it says of an edit, "editing ...",
the program summary at the top level, the help dialog). Those belong to the
editor, not to a language's table.
