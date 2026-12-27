/*
 * What a delete, a cut and a move may leave. A parse error is no harm by itself: the piece that does not parse is drawn inside the block it is in,
 * and can be focused, edited and moved on. But a top-level piece that does not parse is no block (an `error` root is plain text on the page), so a word
 * in it can no longer be focused, read aloud, moved or deleted. An edit of blocks may not take a word out of the blocks: it is refused where more
 * words are in no block after it than before. (A sign alone, a `;` or a `,` that is left over, takes nothing from the program.)
 */
import type { Text } from "@codemirror/state";
import type { LState } from "./state";
import type { TextChange } from "./types";
import { drawn, type BlockNode } from "./node";

const WORD = /[\p{L}\p{N}_$]+/gu;

/** how many words of `doc`, the text of `state`, are in no block and no comment */
export function looseWords(state: LState, doc: Text): number {
  const { errs, roots } = state;
  if (!errs.length) return 0; // (every piece of a text that parses is in a block)
  let n = 0;
  let at = 0;
  const count = (to: number): void => {
    if (to > at) n += doc.sliceString(at, to).match(WORD)?.length ?? 0;
  };
  // (the state's own starts: a root's `from` is its place in the state that the view holds, and this one may only be tried)
  state.starts.toArray().forEach((from, i) => {
    if (!drawn(roots[i])) return;
    count(from);
    at = Math.max(at, from + (roots[i] as BlockNode).t);
  });
  count(doc.length);
  return n;
}

/** is this character part of a word? */
export const isWord = (c: string): boolean => /[\p{L}\p{N}_$]/u.test(c);
/**
 * `changes` (in the order of the text) with a space wherever they would make one word of two. Near a parse error a block can end with the space
 * after it, or in the middle of a word: `x = lambda 1` minus the block `lambda ` would be `x1`.
 */
export function apart(text: string, changes: TextChange[]): TextChange[] {
  let left = ""; // (the character before the change, as it will be)
  let end = 0;
  return changes.map((c, i) => {
    if (c.from > end) left = text[c.from - 1];
    const right = changes[i + 1]?.from === c.to ? "" : (text[c.to] ?? "");
    let { insert } = c;
    if (isWord(left) && isWord(insert ? insert[0] : right))
      insert = ` ${insert}`;
    if (isWord(insert.slice(-1)) && isWord(right)) insert += " ";
    left = insert.slice(-1) || left;
    end = c.to;
    return { ...c, insert };
  });
}
