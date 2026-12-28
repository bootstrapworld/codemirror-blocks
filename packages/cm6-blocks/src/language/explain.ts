/**
 * Does an edit parse? The old editor refused an edit box whose text did not
 * parse (the parser threw). A Lezer parser does not throw: it returns a tree
 * with error nodes. So: an edit "does not parse" when the text with the edit
 * applied has MORE error nodes than the text before it, counting only the
 * top-level forms that touch the edited range. The message comes from the
 * table's optional `explain`,
 * else a generic sentence.
 */
import type { ReadonlyNode, TextChange } from "../model/types";
import { edited } from "./edited";
import type { BlockTable } from "./lezer";

export const errorsIn = (
  roots: readonly ReadonlyNode[],
  a: number,
  b: number
): ReadonlyNode[] => {
  const out: ReadonlyNode[] = [];
  const go = (n: ReadonlyNode) => {
    if (n.kind === "error") out.push(n);
    for (const s of n.slots) for (const k of s.nodes) go(k);
  };
  for (const r of roots) if (r.to >= a && r.from <= b) go(r);
  return out;
};

/** "line L, column C" (both from 1) of an offset */
export function place(text: string, pos: number): string {
  const before = text.slice(0, pos);
  const line = before.split("\n").length;
  return `line ${line}, column ${pos - (before.lastIndexOf("\n") + 1) + 1}`;
}

export const END_MESSAGE =
  "Unexpected end of the text: a bracket or a quote may be missing";

/** the sentence for the error node `e` of `text` */
export function explainError(
  table: BlockTable | undefined,
  text: string,
  e: ReadonlyNode
): string {
  const own = table?.explain?.(text, e.from, e.to);
  if (own) return own;
  if (e.to === e.from || e.from >= text.trimEnd().length) return END_MESSAGE;
  const token = text.slice(e.from, e.to).split(/\s/)[0];
  return `Unexpected "${token}" at ${place(text, e.from)}`;
}

/**
 * the message that refuses `change` of `text`, or null if the edit parses; `written`: all that is written with it (`change` and what the
 * language adds, such as the new name in the closing tag)
 */
export function refusal(
  language: {
    parse(text: string): readonly ReadonlyNode[];
    table?: BlockTable;
  },
  text: string,
  change: TextChange,
  written: readonly TextChange[] = [change]
): string | null {
  const { text: next, changes, spans } = edited(text, written);
  let now: readonly ReadonlyNode[];
  try {
    now = language.parse(next);
  } catch {
    return END_MESSAGE;
  }
  const last = changes.length - 1;
  const bad = errorsIn(now, spans[0].from, spans[last].to);
  if (!bad.length) return null;
  let before: readonly ReadonlyNode[] = [];
  try {
    before = language.parse(text);
  } catch {
    // (the text before was not readable either: nothing to compare with)
  }
  const old = errorsIn(before, changes[0].from, changes[last].to);
  if (bad.length <= old.length) return null;
  return explainError(language.table, next, bad[0]);
}

const CLOSER: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
/** a sentence for the first unbalanced bracket or quote of `text`, if there is one */
export function explainBrackets(text: string): string | undefined {
  const open: { ch: string; at: number }[] = [];
  const where = (pos: number) => place(text, pos);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === ";") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "#" && text[i + 1] === "\\") {
      i += 2; // a character: #\( is not a bracket
    } else if (c === "#" && text[i + 1] === "|") {
      const end = text.indexOf("|#", i + 2);
      if (end < 0) return `Missing "|#" to close the comment at ${where(i)}`;
      i = end + 1;
    } else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      if (j >= text.length)
        return `Missing the closing quote of the string at ${where(i)}`;
      i = j;
    } else if (CLOSER[c]) open.push({ ch: c, at: i });
    else if (c === ")" || c === "]" || c === "}") {
      const top = open.pop();
      if (!top) return `Unexpected "${c}" at ${where(i)}: no bracket is open`;
      if (CLOSER[top.ch] !== c)
        return `Unexpected "${c}" at ${where(i)}: "${CLOSER[top.ch]}" is needed to close the "${top.ch}" at ${where(top.at)}`;
    }
  }
  const top = open.pop();
  return top
    ? `Missing "${CLOSER[top.ch]}" to close the "${top.ch}" at ${where(top.at)}`
    : undefined;
}
