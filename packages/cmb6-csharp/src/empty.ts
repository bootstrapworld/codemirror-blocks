import { bracedEmptyChange, type BlockTable } from "@bootstrapworld/cm6-blocks";

const braced = bracedEmptyChange({
  // comments, directives and strings
  skip: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|#[^\n]*|\$?@\$?"(?:[^"]|"")*"?|\$?"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/g,
  // (`new Foo { ... }` has none)
  bare: "new",
  initialized: ["constant", "variable"],
});

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner */
export const emptyChange: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  text,
  snippet
) => {
  const { kind, slots } = slot.owner;
  if (slot.name !== "value" || kind !== "property")
    return braced(slot, text, snippet);
  // (`string S { get; } = "a";`: a value ends in a `;` of its own. A property with an arrow has none)
  const accessors = slots.find((s) => s.name === "accessors")?.nodes[0];
  return (
    accessors && {
      from: accessors.to,
      to: accessors.to,
      insert: ` = ${snippet};`,
    }
  );
};
