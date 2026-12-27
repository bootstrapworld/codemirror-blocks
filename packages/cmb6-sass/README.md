# @bootstrapworld/cmb6-sass

Sass in its SCSS syntax (`.scss`), for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): a Lezer grammar
([`src/sass.grammar`](src/sass.grammar)), the table of blocks built on it, and its Spanish phrases. The blocks that Sass has from CSS
come from [`@bootstrapworld/cmb6-css`](../cmb6-css) (a peer dependency; its parser stays out of a bundle that does not use it).

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { sassParser, sassTable, sassEs } from "@bootstrapworld/cmb6-sass";

createBlockEditor(parent, "$gap: 4px;\n", {
  parser: sassParser,
  table: withLocales(sassTable, { es: sassEs }),
  editorLocales: { es: spanishEditor },
});
```

## What is a block

Every rule, declaration and `@` statement; each `@else if` and `@else`; the names, parameters and arguments of mixins and functions;
maps and their entries; lists; and every value down to variables, numbers and names. A selector is one block, edited as text, and so is
the condition of a `@media` and a `#{...}`.

## Why a grammar of its own

The grammar starts from [`@lezer/sass`](https://github.com/lezer-parser/sass) 1.1.0 (MIT, see [`src/LICENSE`](src/LICENSE)). That one is
made for colouring text, and reads as errors much that is in everyday Sass: `.m-#{$i}`, maps with plain, numeric or variable keys, lists
in parentheses, `> a { }` inside a rule, `-$x`, `@import "a", "b"`, `@each $a in 1, 2, 3`, `@extend %a !optional`, `@keyframes #{$n}`. It
also has no precedence of operators and reads `1+2` as two numbers. In this grammar a declaration and an `@` statement hold their `;`.

Not read (they are shown as errors): the old `filter: progid:...` and `alpha(opacity=50)`, a declaration with both a value and a block
(`margin: 0 { left: 1px }`), and `@elseif` in one word.

The indented syntax (`.sass`) is not read: there the line breaks and the indentation are what CSS's `;`, `{` and `}` are, so all that the
table writes would have to be written another way. It would be a language of its own beside this one.

## Changing the grammar

`npm run grammar --workspace=@bootstrapworld/cmb6-sass` writes `src/parser.ts` and `src/parser.terms.ts`. The words, the `#{ }`, the
comments and the signs `+` and `-` are read by [`src/tokens.ts`](src/tokens.ts).
