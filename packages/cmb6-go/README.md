# @bootstrapworld/cmb6-go

Go for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import { goParser, goTable, goEs } from "@bootstrapworld/cmb6-go";

createBlockEditor(parent, text, {
  parser: goParser,
  table: withLocales(goTable, { es: goEs }),
});
```

Types are one block each, edited as text, as are type parameters and type arguments; a `struct` or `interface` is a block with its
members. The statements of a `switch` or `select` follow their `case` in one list.

A statement ends with its line. One put beside another on a line gets a `;`.

`goParser` is built from the grammar of [`@lezer/go`](https://github.com/lezer-parser/go) 1.0.2 (MIT, `src/LICENSE`), copied to
`src/go.grammar` with these fixes, which that version needs for blocks:

- `.`, `[...]` and calls bind more tightly than operators (`a + f(b)` was read as `(a + f)(b)`, `p.x - q.x` as `(p.x - q).x`);
- a line break after `true`, `false` or `nil` ends the statement;
- so does a line break after a block comment, or in one (`x := 1 /* c */`);
- `for range x`, with no variables, parses.

`npm run grammar` writes `src/parser.ts` from it. If `@lezer/go` fixes these, the copy can go.
