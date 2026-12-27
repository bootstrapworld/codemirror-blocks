# @bootstrapworld/cmb6-php

PHP for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): a Lezer grammar ([`src/php.grammar`](src/php.grammar)), the table of blocks built
on it, and its Spanish phrases.

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { phpParser, phpTable, phpEs } from "@bootstrapworld/cmb6-php";

createBlockEditor(parent, "<?php\n$x = 1;\n", {
  parser: phpParser,
  table: withLocales(phpTable, { es: phpEs }),
  editorLocales: { es: spanishEditor },
});
```

## What is a block

Every statement, declaration, member of a class, parameter, argument and value of PHP 8.4, with the older forms (`if (): ... endif;`,
`list()`, `array()`). These are one block each, edited as text: a type, the attributes and modifiers before a declaration, a string with
the variables in it, and a heredoc.

The page around the PHP is made of blocks too. `?> ... <?php` is a statement, "page text", that can be moved, copied and deleted like any
other; in it are the pieces of text and the `<?= ... ?>`. The text itself is not read as HTML: `<p>a</p>` is one block of text, because a
tag that is opened in one piece can be closed in another, inside an `if`.

An edit writes the `<?php` and `?>` that it needs: a statement dragged above the first line of a page gets both, and so does the place
where a piece of page text is taken out. It also writes the `;` that a statement right before `?>` can do without.

A text with no `<?` in it is read as PHP code, so that a piece of a program can be read alone. A file that is only HTML is therefore not
one for this language.

## Why a grammar of its own

The grammar starts from [`@lezer/php`](https://github.com/lezer-parser/php) 1.0.6 (MIT, see [`src/LICENSE`](src/LICENSE)). That one skips
all that is outside `<?php ... ?>` as if it were a comment, so none of a page could be in a block. This grammar also reads what that one
does not: `<<<"E"`, a heredoc with a line that starts with its name (`Ex` in `<<<E`), `private(set)`, `|>`, and `A::from()`. Statements and members hold their `;`, and parts such as an `elseif` or a `case` are nodes of their own.

Not read (they are shown as errors): `$a{0}`, and a call that passes `&$x`. PHP itself has dropped both.

## Changing the grammar

`npm run grammar --workspace=@bootstrapworld/cmb6-php` writes `src/parser.ts` and `src/parser.terms.ts`. The words, the text outside PHP,
casts, heredocs and what is inside a string are read by [`src/tokens.ts`](src/tokens.ts).
