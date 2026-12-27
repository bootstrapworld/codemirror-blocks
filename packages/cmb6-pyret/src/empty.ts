// Where Pyret puts what goes into a list with nothing in it, when that is a part with a word of its own: `doc:` before the body of a
// function, `where:` before its `end`, `sharing:` before the `where:` or the `end` of a data definition. And the first binding of a `for`:
// nothing in the tree says where its `()` is.
import type { BlockTable, TextChange } from "@bootstrapworld/cm6-blocks";

type ReadonlySlot = Parameters<NonNullable<BlockTable["emptyChange"]>>[0];

const at = (from: number, insert: string): TextChange => ({
  from,
  to: from,
  insert,
});

/** `part` before what is at `end`: on lines of its own where that starts a line, else on the same line */
function before(
  text: string,
  end: number,
  word: string,
  snippet: string
): TextChange {
  const has = snippet.startsWith(word);
  const lineStart = text.lastIndexOf("\n", end - 1) + 1;
  const indent = text.slice(lineStart, end);
  if (!indent.trim()) {
    const lead = has ? "" : `${word}\n${indent}  `;
    return at(lineStart, `${indent}${lead}${snippet}\n`);
  }
  const space = /\s$/.test(indent) ? "" : " ";
  return at(end, `${space}${has ? "" : `${word} `}${snippet} `);
}

/** `()` with nothing but comments in it (each can be read in one way only: no pattern that takes forever) */
const EMPTY_PARENS =
  /^\s*\((?:[^()#]|#\|(?:[^|]|\|(?!#))*\|#|#(?!\|)[^\n]*\n)*\)/;

export function emptyChange(
  slot: ReadonlySlot,
  text: string,
  snippet: string
): TextChange | undefined {
  const { from, to, slots } = slot.owner;
  const first = (name: string) => slots.find((s) => s.name === name)?.nodes[0];
  /** where the word (or the `}`) that closes the block is */
  const close = to - (/\bend$/.test(text.slice(from, to)) ? 3 : 1);
  switch (slot.name) {
    case "where":
      return before(text, close, "where:", snippet);
    case "sharing":
      return before(text, first("where")?.from ?? close, "sharing:", snippet);
    case "binds": {
      const start = first("iterator")?.to ?? to;
      const parens = EMPTY_PARENS.exec(text.slice(start, to));
      if (!parens) return undefined;
      const end = start + parens[0].length - 1;
      return at(end, (/[\s(]/.test(text[end - 1]) ? "" : " ") + snippet);
    }
    case "doc": {
      const body = first("body");
      if (!body) return undefined;
      const doc = snippet.startsWith("doc:") ? snippet : `doc: ${snippet}`;
      const start = text.slice(from, body.from);
      // (a body with nothing in it is right after the colon)
      if (/\S$/.test(start)) return at(body.from, ` ${doc}`);
      const line = /\n([ \t]*)$/.exec(start);
      return at(body.from, doc + (line ? `\n${line[1]}` : " "));
    }
    default:
      return undefined;
  }
}
