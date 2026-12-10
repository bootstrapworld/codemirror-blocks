# cmb6-json

JSON for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/), built on [`@lezer/json`](https://github.com/lezer-parser/json).

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { jsonParser, jsonTable, jsonEs } from "@bootstrapworld/cmb6-json";

createBlockEditor(parent, '{"a": [1, 2]}\n', {
  parser: jsonParser,
  table: withLocales(jsonTable, { es: jsonEs }),
  editorLocales: { es: spanishEditor },
});
```

## What is a block

An object, a property (its name and its value), an array, and each value: a string, a number, `true`, `false`, `null`.

JSON has no comments, so blocks have none either. A document is one value: a second one, a trailing comma, an unquoted name or a
comment is a parse error, and the file is edited as text until it is fixed. Deleting a part that cannot be missing leaves `"..."`.

## Layout

An object's members stand in a column, and so do the items of an array that holds objects or arrays; an array of plain values stays
on one line.
