# @bootstrapworld/cmb6-rust

Rust for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import { rustParser, rustTable, rustEs } from "@bootstrapworld/cmb6-rust";

createBlockEditor(parent, text, {
  parser: rustParser,
  table: withLocales(rustTable, { es: rustEs }),
});
```

Types and patterns are one block each, edited as text, as are `use` paths, generics and `where` clauses. A macro call's arguments are the
runs of tokens between its commas and brackets; a `macro_rules!` definition is drawn as its text.

A statement ends with `;` and a match arm with `,`, except a block's last value and what ends with its own `}`. `punctuationChanges`
adds the one that is needed when a block is moved or put before another.
