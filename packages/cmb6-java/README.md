# @bootstrapworld/cmb6-java

Java for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import { javaParser, javaTable, javaEs } from "@bootstrapworld/cmb6-java";

createBlockEditor(parent, text, {
  parser: javaParser,
  table: withLocales(javaTable, { es: javaEs }),
});
```

It covers what an AP Computer Science class writes. Types are one block each, edited as text, and so are the modifiers and annotations
before a declaration and type parameters. A `case` and its `:` are one block. Records, annotation types and `module` declarations are
drawn as their text.

`@lezer/java` is held at 1.1.x. From 1.2.0 the grammar reads the `>>` that closes `ArrayList<ArrayList<String>>` as a shift, so nested
generics do not parse. What 1.1.x lacks: `switch` used as a value (and so `yield`), and some class literals (`String.class`).
