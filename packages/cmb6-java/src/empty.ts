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

/** a comma with only blanks and comments before it (each can be read in one way only, or a ruler of slashes takes forever) */
const COMMA = /^(?:\s|\/\/[^\n]*(?:\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*,/;

/**
 * The body of an `enum`: its constants, and after a `;` its members (`{ A, B; int x; }`). Undefined: before the closing bracket, as in any list.
 */
const inEnumBody: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  text,
  snippet
) => {
  const { from, to, slots } = slot.owner;
  const nodesOf = (name: string) =>
    slots.find((s) => s.name === name)?.nodes ?? [];
  if (slot.name === "constants")
    return nodesOf("members").length
      ? { from: from + 1, to: from + 1, insert: " " + snippet }
      : undefined;
  if (text[to - 1] !== "}") return undefined;
  // (the comma after the last constant stays before the `;`, and the comments after it stay before the member)
  const last = nodesOf("constants")
    .filter((n) => n.kind !== "comment")
    .pop();
  const comma = last && COMMA.exec(text.slice(last.to, to));
  const end = (last?.to ?? from + 1) + (comma ? comma[0].length : 0);
  const rest = text.slice(end, to - 1);
  const comments = rest.trimEnd();
  const line = text.slice(
    text.lastIndexOf("\n", end + comments.length - 1) + 1
  );
  const gap =
    rest.includes("\n") && (last || comments)
      ? "\n" + /^[ \t]*/.exec(line)![0]
      : " ";
  return {
    from: end,
    to: end + comments.length,
    insert: last
      ? `;${comments}${gap}${snippet}`
      : `${comments}${gap}; ${snippet}`,
  };
};

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner */
export const emptyChange: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  text,
  snippet
) => {
  const { kind, slots, from, to } = slot.owner;
  if (kind === "enumbody") return inEnumBody(slot, text, snippet);
  // (the members of an `enum` that has none: the block is the `;`)
  if (kind === "classbody" && text.slice(from, to) === ";")
    return { from: to, to, insert: " " + snippet };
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
