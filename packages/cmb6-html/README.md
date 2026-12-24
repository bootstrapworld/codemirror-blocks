# @bootstrapworld/cmb6-html

HTML for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import { htmlParser, htmlTable, htmlEs } from "@bootstrapworld/cmb6-html";

createBlockEditor(parent, text, {
  parser: htmlParser,
  table: withLocales(htmlTable, { es: htmlEs }),
});
```

## What is a block

- An element: its tag name, its attributes and its children. `<br>`, `<img>` and an SVG `<path />` are empty elements: nothing goes in them.
- The tag name. Renaming it renames the closing tag.
- An attribute: its name and its value.
- A run of text, with the `&amp;`-style references in it; the contents of `<script>`, `<style>` and `<textarea>`.
- A comment, the doctype, a processing instruction.

## Closing tags are required

HTML lets some closing tags be left out (`<li>`, `<p>`, `<td>`). Blocks do not: "inside the item, at its end" and "after the item"
would be the same place in the text. A file that leaves one out is a parse error, so it is edited as text until the tag is written.
A closing tag that closes nothing, and a `<` that starts no tag (write `&lt;`), are errors too.

## Spacing

A child written among siblings that stand on lines of their own gets a line of its own; one written into a line stays in that line, so
no line break appears in the page. Two texts that an edit would bring together are kept apart by one space.

## Deleting a name

A name cannot be missing, so deleting one leaves a placeholder to type over: `x-tag` for a tag name (`wbr` for an empty element)
and `data-name` for an attribute name.

Some names say how the element is read: `<script>` and `<textarea>` hold text, not markup, and `<svg>` has empty elements of its own.
Where what is in the element would not parse without its name, the name cannot be deleted. Edit it, or delete the element.
