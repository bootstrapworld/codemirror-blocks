# @bootstrapworld/cmb6-css

CSS for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import { cssParser, cssTable, cssEs } from "@bootstrapworld/cmb6-css";

createBlockEditor(parent, text, {
  parser: cssParser,
  table: withLocales(cssTable, { es: cssEs }),
});
```

- A selector (`nav > a:hover`) and the condition of an `@media` or `@supports` are one block each, edited as text.
- Values separated by commas (`transition: opacity 1s, color 2s`) are grouped; a group of one value is that value.
- The `;` between declarations belongs to no block: `semicolonChanges` adds and removes it as blocks are moved.
- `@scope`, `@font-feature-values`, `if()` and `[ ]` or `{ }` values are drawn as their text.
