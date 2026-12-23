// Where Python puts what goes into a list with nothing in it, when that needs lines of its own: the first clause after an `if`.
import { parser } from "@lezer/python";
import type { BlockTable, TextChange } from "@bootstrapworld/cm6-blocks";

type ReadonlySlot = Parameters<NonNullable<BlockTable["emptyChange"]>>[0];

const lineStart = (text: string, pos: number): number =>
  text.lastIndexOf("\n", pos - 1) + 1;
/** the blank space that starts the line of `pos` */
const indentOf = (text: string, pos: number): string =>
  /^[ \t]*/.exec(text.slice(lineStart(text, pos)))![0];

/** `snippet` with `indent` before each of its lines but the first and those that start inside a string */
function indented(snippet: string, indent: string): string {
  if (!indent || !snippet.includes("\n")) return snippet;
  const strings: { from: number; to: number }[] = [];
  parser.parse(snippet).iterate({
    enter: (n) => {
      if (/String$/.test(n.name)) strings.push({ from: n.from, to: n.to });
    },
  });
  return snippet.replace(/\n(?=[^\n])/g, (line, at: number) =>
    strings.some((s) => s.from <= at && at < s.to) ? line : line + indent
  );
}

export function emptyChange(
  slot: ReadonlySlot,
  text: string,
  snippet: string
): TextChange | undefined {
  const { owner } = slot;
  if (owner.kind !== "if" || slot.name !== "rest") return undefined;
  const then = owner.slots.find((s) => s.name === "then")?.nodes[0];
  if (!then) return undefined;
  // (after the last line of the body, with the comment there, and before the blank lines that follow it)
  const end = text.slice(0, then.to).trimEnd().length;
  const eol = text.indexOf("\n", end);
  const at = eol < 0 ? text.length : eol;
  const indent = indentOf(text, owner.from);
  // (as far in as the body is, if that starts a line)
  const first = then.slots.flatMap((s) => s.nodes)[0];
  const own = first ? indentOf(text, first.from) : "";
  const inner =
    own.length > indent.length && own.startsWith(indent)
      ? own
      : indent + "    ";
  const clause = /^(elif|else)\b/.test(snippet)
    ? indented(snippet, indent)
    : `else:\n${inner}${indented(snippet, inner)}`;
  return { from: at, to: at, insert: `\n${indent}${clause}` };
}
