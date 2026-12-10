# @bootstrapworld/cmb6-scheme

Scheme for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import {
  schemeParser,
  schemeTable,
  schemeEs,
} from "@bootstrapworld/cmb6-scheme";

createBlockEditor(parent, text, {
  parser: schemeParser,
  table: withLocales(schemeTable, { es: schemeEs }),
});
```
