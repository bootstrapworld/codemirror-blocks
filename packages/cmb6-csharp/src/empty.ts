import { bracedEmptyChange } from "@bootstrapworld/cm6-blocks";

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner */
export const emptyChange = bracedEmptyChange({
  // comments, directives and strings
  skip: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*|\$?@\$?"(?:[^"]|"")*"?|\$?"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/g,
  // (`new Foo { ... }` has none)
  bare: "new",
  initialized: ["constant", "variable"],
});
