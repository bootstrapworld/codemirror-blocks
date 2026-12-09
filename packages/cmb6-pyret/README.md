# @bootstrapworld/cmb6-pyret

Pyret for [`@bootstrapworld/cm6-blocks`](../cm6-blocks/): a language mode in a package of its own, like
`cmb6-wescheme`, that imports only the editor's public API.

```ts
import { createBlockEditor } from "@bootstrapworld/cm6-blocks";
import { pyretParser, pyretTable } from "@bootstrapworld/cmb6-pyret";

createBlockEditor(parent, "fun f(x): x + 1 end\n", {
  parser: pyretParser as never,
  table: pyretTable,
});
```

**The reader.** There is no Lezer grammar: Pyret's grammar depends on whitespace (`f(x)` is a call,
`f (x)` is two expressions; `a-b` is one name, `a - b` a subtraction; `f<A>` is an instantiation,
`a < b` a comparison), which an LR grammar cannot say without a tokenizer that remembers the
space before each token. `src/read.ts` is a tokenizer and a recursive-descent parser written from
the grammar and the tokenizer that Pyret publishes (`brownplt/pyret-lang`, `src/js/base/pyret-grammar.bnf`
and `pyret-tokenizer.js`); `src/tree.ts` turns what it reads into a Lezer tree. It reads whole files
of the language's own test suite and trove without an error.

**What are blocks.** Names and literals, operations, calls, `.`, `!`, `[]` and `.{}`, objects, tuples,
`[list: ...]` constructions, `lam`, `method` and `fun` (with their `doc:`, `where:` and return
type), `data` with its variants and `sharing:`, `if`/`else if`/`else`, `ask`, `cases`, `when`, `for`,
`block:`, `check:`/`examples:` with their tests (`is`, `raises`, `satisfies`, ...), definitions
(`x = ...`, `var`, `rec`, `:=`, `type`, `newtype`, contracts) and annotations, as blocks of their own.
Modules (`use`, `include`, `import`, `provide`), `let`/`letrec`/`type-let`, `spy:`, tables (`table:`,
`load-table:`, `select`, `sieve`, `order`, `extract`, `transform`, `extend`) and `reactor:` are blocks too.

**Errors.** An error is a node of its own, from where the statement started to the token that Pyret
could not read, so the rest of the program stays blocks; the table's `explain` rule gives the
sentence (`expected end, found the end of the program`).

Specs: `spec/read.test.ts` (the reader) and `spec/pyret.test.ts` (the blocks and the editor); the
soak runs the language with `npm run soak -- --language pyret`.
