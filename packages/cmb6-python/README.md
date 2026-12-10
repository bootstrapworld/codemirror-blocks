# @bootstrapworld/cmb6-python

Python for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import {
  pythonParser,
  pythonTable,
  pythonEs,
} from "@bootstrapworld/cmb6-python";

createBlockEditor(parent, text, {
  parser: pythonParser,
  table: withLocales(pythonTable, { es: pythonEs }),
});
```
