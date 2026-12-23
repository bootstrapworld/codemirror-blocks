import {
  between,
  bracedEmptyChange,
  type BlockTable,
} from "@bootstrapworld/cm6-blocks";

const braced = bracedEmptyChange({
  // comments and strings
  skip: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/g,
  // (an enum constant with no arguments)
  bare: "constant",
});

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner */
export const emptyChange: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  text,
  snippet
) => {
  const { kind, slots } = slot.owner;
  if (slot.name !== "generics" || kind !== "method")
    return braced(slot, text, snippet);
  // (`<T> void m()`: before what the method returns, or the name of a constructor)
  const next = slots.slice(slots.indexOf(slot) + 1).flatMap((s) => s.nodes)[0];
  return (
    next && {
      from: next.from,
      to: next.from,
      insert: between("<", ">")(snippet) + " ",
    }
  );
};
