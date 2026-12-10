import type { BlockTable, TextChange } from "@bootstrapworld/cm6-blocks";

type Slot = Parameters<NonNullable<BlockTable["emptyChange"]>>[0];

/** comments and strings made blanks, so that no bracket in them counts */
const mask = (text: string): string =>
  text.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/g,
    (m) => m.replace(/[^\n]/g, "_")
  );

/**
 * Where a block written into an EMPTY list goes, when not before the closing bracket of its owner: a Java method ends with the `}` of
 * its body, and its parameters go in the `()` before that.
 */
export function emptyChange(
  slot: Slot,
  text: string,
  snippet: string
): TextChange | undefined {
  const o = slot.owner;
  const at = (pos: number, insert: string): TextChange => ({
    from: pos,
    to: pos,
    insert,
  });
  switch (slot.name) {
    case "params":
    case "args":
    case "parts": {
      // (the first `(` after what the earlier slots hold: not one of an annotation before the name)
      let start = o.from;
      for (const s of o.slots) {
        if (s === slot) break;
        for (const n of s.nodes) start = Math.max(start, n.to);
      }
      const code = mask(text);
      const open = code.indexOf("(", start);
      if (open < 0 || open >= o.to) {
        // (an enum constant with no arguments)
        return o.kind === "constant" ? at(start, `(${snippet})`) : undefined;
      }
      // (the header of a `for (;;)` takes it before its first `;`)
      return at(
        slot.name === "parts" ? open + 1 : code.indexOf(")", open),
        snippet
      );
    }
    case "modifiers":
      return at(o.from, snippet + " ");
    case "value":
      if (o.kind === "return") return at(o.to - 1, " " + snippet);
      return at(o.to, " = " + snippet);
    case "else":
      return at(o.to, " else " + snippet);
    default:
      return undefined;
  }
}
