// The parts of an `import`: a default name, then names in braces, with a comma between the two.
import type { BlockTable } from "@bootstrapworld/cm6-blocks";

/** is there a comma, with only blanks and comments before it? (each can be read in one way only, or a ruler of slashes takes forever) */
export const startsWithComma = (text: string): boolean =>
  /^(?:\s|\/\/[^\n]*(?:\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*,/.test(text);

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner: the default name, before the braces */
export const emptyChange: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  _text,
  snippet
) => {
  const { kind, slots } = slot.owner;
  if (kind !== "import" || slot.name !== "names") return undefined;
  // (none before a `*`: the grammar cannot read `import d, * as b`)
  const group = slots
    .find((s) => s.name === "group")
    ?.nodes.find((n) => n.kind !== "comment");
  return group && { from: group.from, to: group.from, insert: snippet + ", " };
};
