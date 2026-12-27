# @bootstrapworld/cmb6-wast

WebAssembly text (`.wat`, `.wast`) for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): a Lezer grammar
([`src/wast.grammar`](src/wast.grammar)), the table of blocks built on it, and its Spanish phrases.

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { wastParser, wastTable, wastEs } from "@bootstrapworld/cmb6-wast";

createBlockEditor(parent, "(module)\n", {
  parser: wastParser,
  table: withLocales(wastTable, { es: wastEs }),
  editorLocales: { es: spanishEditor },
});
```

## What is a block

Every part of a module (functions with their parameters, results and locals; imports, exports, globals, memories, tables, elements, data,
tags), types (with those of garbage collection), instructions with what belongs to them, and values. Instructions are read in both forms:

- in parentheses, `(i32.add (local.get 0) (i32.const 1))`: the operands are in the block;
- one after another, `local.get 0  i32.const 1  i32.add`, as tools write them. `block`, `loop`, `if` and `try` with all up to their `end`
  are one block.

An instruction of the second form that is put among the operands of one in parentheses gets parentheses. The order in which a block
needs its operands on the stack is not checked: a move can make a module that does not validate.

The commands of test scripts (`assert_return`, `invoke`, `register`) and annotations (`(@custom ...)`) are read as plain lists.

## Why a grammar of its own

`@codemirror/lang-wast` reads a program as words and parentheses. That is enough for colours, but `local.get 0` is two things in a row there,
and `block ... end` is no unit, so most of what a tool writes could not be moved as instructions. This grammar takes its words and signs
(MIT, see [`src/LICENSE`](src/LICENSE)), and adds instructions, `end`, block comments in block comments, and quoted names (`$"a b"`).

An instruction is known by its name: a `.` in it, or one of the few without (`call`, `drop`, `br_if`), listed in
[`src/tokens.ts`](src/tokens.ts). A new one with a `.` needs no change.

## Changing the grammar

`npm run grammar --workspace=@bootstrapworld/cmb6-wast` writes `src/parser.ts` and `src/parser.terms.ts`.
