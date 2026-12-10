# @bootstrapworld/cmb6-javascript

JavaScript for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import {
  javascriptParser,
  javascriptTable,
  javascriptEs,
} from "@bootstrapworld/cmb6-javascript";

createBlockEditor(parent, text, {
  parser: javascriptParser,
  table: withLocales(javascriptTable, { es: javascriptEs }),
});
```
