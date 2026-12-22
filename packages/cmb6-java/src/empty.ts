import { bracedEmptyChange } from "@bootstrapworld/cm6-blocks";

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner */
export const emptyChange = bracedEmptyChange({
  // comments and strings
  skip: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/g,
  // (an enum constant with no arguments)
  bare: "constant",
});
