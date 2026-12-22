// Where a block goes that is put into a list with nothing in it. Lua's lists mostly have no brackets of their own: a body goes
// after `then`, `do`, `else` or `repeat`, or before the `end` of a function; a return value after `return`.
import type { BlockTable, TextChange } from "@bootstrapworld/cm6-blocks";

type ReadonlySlot = Parameters<NonNullable<BlockTable["emptyChange"]>>[0];

const at = (from: number, insert: string): TextChange => ({
  from,
  to: from,
  insert,
});
/** the blank space that starts the line of `pos` */
const indentOf = (text: string, pos: number): string =>
  /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", pos - 1) + 1, pos))![0];
/** one level more: a tab where the program is indented with tabs (as Roblox Studio does), else two spaces */
const step = (text: string): string => (/^ /m.test(text) ? "  " : "\t");

/** a body: its owner is the block that opens it (`then`, `do`...), or the one a function ends with its `end` */
function bodyChange(
  text: string,
  from: number,
  to: number,
  snippet: string
): TextChange {
  const lineStart = text.lastIndexOf("\n", to - 1) + 1;
  if (/\bend$/.test(text.slice(from, to))) {
    const end = to - 3;
    const before = text.slice(lineStart, end);
    if (!before.trim())
      return at(lineStart, before + step(text) + snippet + "\n");
    return at(end, (/\s$/.test(before) ? "" : " ") + snippet + " ");
  }
  const eol = text.indexOf("\n", to);
  const rest = text.slice(to, eol < 0 ? text.length : eol);
  if (/^\s*(--(?!\[).*)?$/.test(rest))
    return at(
      to + rest.length,
      "\n" + indentOf(text, to) + step(text) + snippet
    );
  return at(to, " " + snippet + (/^\s/.test(rest) ? "" : " "));
}

/** the places of the `(` and `)` of a function's parameters: the first pair after its keyword */
function parameters(text: string, from: number): [number, number] | null {
  let open = -1;
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "(") {
      if (open < 0) open = i;
      depth++;
    } else if (c === ")" && --depth === 0) return [open, i];
  }
  return null;
}

export function emptyChange(
  slot: ReadonlySlot,
  text: string,
  snippet: string
): TextChange | undefined {
  const o = slot.owner;
  /** the end of the last block of the owner's slots before this one */
  const after = (): number => {
    let end = -1;
    for (const s of o.slots) {
      if (s === slot) break;
      for (const n of s.nodes) end = Math.max(end, n.to);
    }
    return end;
  };
  switch (slot.name) {
    case "body":
      return bodyChange(text, o.from, o.to, snippet);
    case "params": {
      const p = parameters(text, o.from);
      return p ? at(p[1], snippet) : undefined;
    }
    case "ret": {
      const p = parameters(text, o.from);
      return p ? at(p[1] + 1, ": " + snippet) : undefined;
    }
    case "value":
      // `local x` with nothing after it
      return o.kind === "declare" ? at(o.to, " = " + snippet) : undefined;
    case "values":
      // (a bare `return`; a `for ... in` always has something there)
      return o.kind === "return" ? at(o.to, " " + snippet) : undefined;
    case "step":
      return at(after(), ", " + snippet);
    case "elifs":
    case "else": {
      // before the `else` that is there, else before the `if`'s own `end`
      const other = o.slots.find((s) => s.name === "else")?.nodes[0];
      let end = slot.name === "elifs" && other ? other.from : o.to - 3;
      // (the `else` of a value, `if a then 1 else 2`, is not in the block after it)
      const word = other
        ? text.slice(after(), other.from).search(/\belse\b/)
        : -1;
      if (word >= 0) end = after() + word;
      const lineStart = text.lastIndexOf("\n", end - 1) + 1;
      const before = text.slice(lineStart, end);
      if (!before.trim()) return at(lineStart, before + snippet + "\n");
      return at(end, snippet + " ");
    }
    case "args":
      // `f"x"` and `f{1}` have no brackets to put a second argument in
      return undefined;
    default:
      return undefined;
  }
}
