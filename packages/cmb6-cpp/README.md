# @bootstrapworld/cmb6-cpp

C++ for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import { cppParser, cppTable, cppEs } from "@bootstrapworld/cmb6-cpp";

createBlockEditor(parent, text, {
  parser: cppParser,
  table: withLocales(cppTable, { es: cppEs }),
});
```

It covers what an introductory course writes. Types are one block each, edited as text (`const` and `static` are words in front), as are
declared names with a sign (`*p`, `&r`, `a[10]`), template parameter lists and base classes. A chain of `<<` from `cout`, `cerr` or `clog`
(and of `>>` from `cin`) is one block with a list of values. Each preprocessor line is a block: `#include` and `#define` have parts, the
others are their text.

What it does not cover (unions, `extern "C"`, `goto` and labels, concepts, coroutines, attributes) is a block of its own text.

The `;` after a class, struct, enum or template is part of its block. `cppChanges` keeps a moved or removed block a program: a directive
gets a line of its own, a value taken out of a stream takes its `<<`, and a statement written without its `;` gets one.
