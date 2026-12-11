# @bootstrapworld/cmb6-lua

Lua, as Roblox's Luau writes it, for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): a Lezer grammar of its own
([`src/lua.grammar`](src/lua.grammar)), the table of blocks built on it, and its Spanish phrases.

```ts
import {
  createBlockEditor,
  withLocales,
  spanishEditor,
} from "@bootstrapworld/cm6-blocks";
import { luaParser, luaTable, luaEs } from "@bootstrapworld/cmb6-lua";

createBlockEditor(parent, 'print("hello")\n', {
  parser: luaParser,
  table: withLocales(luaTable, { es: luaEs }),
  editorLocales: { es: spanishEditor },
});
```

## What the grammar reads

- Lua 5.1: assignments, `local`, functions and methods (`a.b:c`), calls (also `f "x"` and `f { }`), `if` / `elseif` / `else`,
  `while`, `repeat`, both `for` loops, `do`, `break`, `return`, tables, every operator with its precedence, long strings
  (`[==[ ... ]==]`) and long comments (`--[==[ ... ]==]`)
- from Luau: compound assignment (`+=`, `..=` and so on), `//`, `continue`, type annotations on locals, parameters and returns,
  `type` and `export type` aliases, `::` casts, `if` expressions, backtick strings

Left out: `goto` and labels, `<const>` / `<close>`, and the bit operators of Lua 5.3 (Luau has none of these). The `{...}` inside a
backtick string is part of the string, not blocks of its own (a backtick inside one does not parse). Attributes (`@native`) are not
read. In a type, `x :: number < 5` reads `<` as the start of type arguments, as Luau does: write `(x :: number) < 5`.

A statement that starts with `(` and follows another is, as in Lua, a call of what comes before it, so such a statement should
have a `;` in front of it. The editor does not add one.

## What is a block

Every statement, each `elseif` and `else`, the bodies, functions and their parameters, fields of a table, and every expression
down to names and values. A type is one block, edited as text.

An editor must not leave a program that does not parse, so nothing can be put after a `return` in its body, as Lua requires.

## Changing the grammar

`npm run grammar --workspace=@bootstrapworld/cmb6-lua` writes `src/parser.ts` and `src/parser.terms.ts`. The long brackets are read
by [`src/tokens.ts`](src/tokens.ts).
