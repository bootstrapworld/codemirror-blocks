# cmb6-xml

XML for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/), built on [`@lezer/xml`](https://github.com/lezer-parser/xml).

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { xmlParser, xmlTable, xmlEs } from "@bootstrapworld/cmb6-xml";

createBlockEditor(parent, '<list><item id="1">apples</item></list>\n', {
  parser: xmlParser,
  table: withLocales(xmlTable, { es: xmlEs }),
  editorLocales: { es: spanishEditor },
});
```

## What is a block

An element (its tag name, its attributes and its children), an empty element (`<a/>`), an attribute (its name and value), a run of
text, a `CDATA` section, a comment, a doctype and a processing instruction such as `<?xml …?>`.

## Closing tags

Every element needs a closing tag that matches it, in the same case. A file where one does not is a parse error: it is edited as text
until it is written. Renaming a tag in blocks renames its closing tag.

## What is not checked

The grammar is not a validator. Several elements at the top (a fragment), text outside them and an attribute written twice are all
read as blocks, though a strict XML reader would reject them.

## Spacing

A child written among siblings that stand on lines of their own gets a line of its own; one written into a line stays in that line, so
no line break appears in the document. Two texts that an edit would bring together are kept apart by one space.

## Deleting a part

A name cannot be missing, so deleting a tag or attribute name leaves `_` to type over; deleting an attribute's value leaves `"..."`.
