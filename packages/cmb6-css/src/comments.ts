import type { BlockTable } from "@bootstrapworld/cm6-blocks";

/** is `text` a comment that nothing closes? */
const openComment = (text: string): boolean =>
  text.startsWith("/*") && !text.slice(2).endsWith("*/");

/**
 * The parser lets a comment go on to the end of the text. It is damage, as in the other languages: a block that a move puts after such a
 * comment would become part of it (soak seed 30026481).
 */
export const damaged: NonNullable<BlockTable["damaged"]> = (n, text) =>
  n.name === "Comment" && openComment(text.slice(n.from, n.to));

export const explainComment: NonNullable<BlockTable["explain"]> = (
  text,
  from,
  to
) =>
  openComment(text.slice(from, to))
    ? `The comment on line ${text.slice(0, from).split("\n").length} has no end: it needs a */`
    : undefined;
