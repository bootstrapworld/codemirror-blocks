/**
 * Where a block let go over bare whitespace would land, as a line to draw: the write puts the block at exactly `pos`, and a line break
 * only where text of the same line would run into it (see `atChange`), so the block ends up
 * - on the line below, when text comes before `pos` on its line ("below": the line is drawn at the bottom of that line),
 * - on the line above the text, when only text comes after `pos` ("above": at the top of that line),
 * - on the blank line itself ("here": a line through its middle).
 */
export type DropLine = "above" | "below" | "here";
export function dropLineAt(text: string, pos: number): DropLine {
  const start = text.lastIndexOf("\n", pos - 1) + 1;
  const eol = text.indexOf("\n", pos);
  const before = text.slice(start, pos);
  const after = text.slice(pos, eol < 0 ? text.length : eol);
  if (/\S/.test(before)) return "below";
  return /\S/.test(after) ? "above" : "here";
}
