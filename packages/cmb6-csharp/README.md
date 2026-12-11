# @bootstrapworld/cmb6-csharp

C# for [`@bootstrapworld/cm6-blocks`](../cm6-blocks): the Lezer grammar, the table of blocks built on it, and its Spanish phrases.

```ts
import { createBlockEditor, withLocales } from "@bootstrapworld/cm6-blocks";
import {
  csharpParser,
  csharpTable,
  csharpEs,
} from "@bootstrapworld/cmb6-csharp";

createBlockEditor(parent, text, {
  parser: csharpParser,
  table: withLocales(csharpTable, { es: csharpEs }),
});
```

It covers what a Unity or game design class writes: classes, structs, interfaces and enums, fields, properties, methods and local
functions, `MonoBehaviour` scripts with their attributes, generics, `foreach`, lambdas, `switch`, `try`, `yield return`,
`async` and `await`. Types are one block each, edited as text, and so are the attributes and modifiers before a declaration and a
`where` clause. An interpolated string (`$"..."`) is one block. A `#region` or `#if` line is kept like a comment and stays where it is
when the blocks around it move.

These do not parse, and are shown as errors: tuples (`(1, 2)`, `var (a, b) = ...`), records, indexers and operator overloads,
`delegate { }` written as a value, `<`, `>`, `and` and `or` patterns in a `switch` statement, and `?[`.

`csharpParser` is a grammar of its own, `src/csharp.grammar`, built on that of [`@lezer/java`](https://github.com/lezer-parser/java)
1.1.3 (MIT, `src/LICENSE`); `npm run grammar` writes `src/parser.ts` from it. The two C# grammars on npm could not drive blocks:
`@replit/codemirror-lang-csharp` 6.2.0 reports an error on `int x;` and gives methods and statements no nodes of their own, and
`lezer-csharp-simple` reads a program as a flat list of words.
