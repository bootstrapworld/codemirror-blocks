# @bootstrapworld/cm6-wescheme

WeScheme for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/): a second Scheme
mode, next to the Scheme that comes with the editor. Like CodeMirror's own
languages, it is a package of its own and imports only the editor's public API.

```ts
import { createLezerBlockEditor } from "@bootstrapworld/cm6-blocks";
import { weschemeParser, weschemeTable } from "@bootstrapworld/cm6-wescheme";

createLezerBlockEditor(parent, "(define-struct point (x y))\n", {
  parser: weschemeParser as never,
  table: weschemeTable,
});
```

It reads the forms that WeScheme's own parser made nodes of: `define` (a value,
a function), `define-struct`, `define-values`, `lambda` and `λ`, `let`, `let*`,
`letrec`, `local`, `cond`, `case`, `if`, `begin`, `and`, `or`, `when`, `unless`,
`require` and `provide`. A form of the wrong shape is a call, as in the old
parser, and `...` is a blank. `local`, `case`, `provide`, `define-values` and
quoted forms are blocks here; the old editor drew them as text.

There is no Lezer grammar. The reader (numbers with rationals and `#x`-style
prefixes, `|sym|`, characters, nested `#| |#` and `#;` comments, `'` `` ` `` `,`
`,@`) is a small `Parser` of our own, written from the old lexer's rules, so a
name such as `3d-point` is one symbol (the Lezer Scheme grammar reads it as `3`
and `d-point`), and a line that starts with `<`, `>` or a non-ASCII word is not
glued to the next one.

A parse error is an error node, so the rest of the program stays blocks, and its
message is the old lexer's (`read: expected a ) to close (`, `read: unexpected
\`)'`, `read: unknown escape sequence \q in string`, ...): the table's `explain`
rule (`explainWescheme`) gives it, and an edit that would add an error is refused
with it. `weschemeErrors(text)` lists them.

**Spanish.** `weschemeEs` is a second spoken language, a named export of its own (a bundle that does not import it does not carry it; add it with `withLocales(weschemeTable, { es: weschemeEs })`): what each block is called, what a
screen reader says of it and the explanation of a reader error (`src/spanish.ts`). Pick it with
the editor's `locale: "es"` option or `ed.setLocale("es")`; `ed.locales()` lists what is on offer.
The editor's own words (announcements, the summary) are `spanishEditor` from `@bootstrapworld/cm6-blocks`: pass it as `editorLocales: { es: spanishEditor }`
and the same code picks both. The Spanish of an error is made from the English sentence of the
reader, so a new reader error needs a line in `translateError`.

The demo of `cm6-blocks` has it as "WeScheme". Specs: `spec/wescheme.test.ts`
(run from the repository root with `npm test`).
