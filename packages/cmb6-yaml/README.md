# @bootstrapworld/cmb6-yaml

YAML for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the table of blocks on [`@lezer/yaml`](https://github.com/lezer-parser/yaml), and its
Spanish phrases.

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { yamlParser, yamlTable, yamlEs } from "@bootstrapworld/cmb6-yaml";

createBlockEditor(parent, "a: 1\n", {
  parser: yamlParser,
  table: withLocales(yamlTable, { es: yamlEs }),
  editorLocales: { es: spanishEditor },
});
```

## What is a block

The pairs of a mapping, the items of a list, the mappings and lists themselves (with a line for each entry, or in `{ }` and `[ ]`), and the
values: text, strings, numbers, booleans, null, blocks of text (`|`, `>`), aliases. An anchor or a tag is a block with the value it is on. The
entries of a document are the top-level blocks, and so are `---`, `...` and directives. A key with nothing after it has an empty place.

## What a move writes

- All lines of a block get the indentation of the new place, those of strings and blocks of text too: in YAML that is not part of the text.
  How far the lines of a block of text are in from one another stays the same.
- Among the items of a list a pair or a value gets a `- `; among pairs an item loses it, and a value becomes a key (`x:`, or `? x` when it has
  lines). After a key, a list or a mapping starts on the next line.

This is in [`src/indentation.ts`](src/indentation.ts) and [`src/changes.ts`](src/changes.ts).

## Limits

- A block that needs lines of its own (a block of text, a mapping with a line for each pair) that is put in `[ ]` or `{ }` is a parse error
  there; it is drawn, and can be undone or moved on.
- The blank lines at the end of a `|+` or `>+` block are its text for YAML, but not in the parser's node: a move leaves them behind.
- Tabs count as one column.
- Nothing checks that an alias has its anchor before it, or that a key is there once.
