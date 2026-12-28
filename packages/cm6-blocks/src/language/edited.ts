/*
 * What an `adjustChanges` starts with: the text that `changes` make of `text`, where the text of each change is in it, and the way back, when that
 * result turns out to need a sign somewhere.
 */
import type { TextChange } from "../model/types";

/** a sign that the result needs before its offset `at` */
export interface Sign {
  at: number;
  insert: string;
}

/** `changes` (non-overlapping, any order) made to `text` */
export interface Edited {
  /** the changes in the order of the text */
  changes: TextChange[];
  /** the text after them */
  text: string;
  /** where the text that each of them writes is in it */
  spans: { from: number; to: number }[];
  /** where `at`, which is in none of the spans, was before them */
  before(at: number): number;
  /** the changes, with these signs too: in the change where the sign is at what that writes, else as one of its own */
  with(signs: readonly Sign[]): TextChange[];
}

const inOrder = (changes: readonly TextChange[]): TextChange[] =>
  [...changes].sort((a, b) => a.from - b.from || a.to - b.to);

export function edited(text: string, changes: readonly TextChange[]): Edited {
  const cs = inOrder(changes);
  const spans: Edited["spans"] = [];
  let out = "";
  let end = 0;
  for (const c of cs) {
    out += text.slice(end, c.from);
    spans.push({ from: out.length, to: out.length + c.insert.length });
    out += c.insert;
    end = c.to;
  }
  const before = (at: number): number => {
    const i = spans.filter((s) => s.to <= at).length - 1;
    return i < 0 ? at : at - spans[i].to + cs[i].to;
  };
  return {
    changes: cs,
    text: out + text.slice(end),
    spans,
    before,
    with(signs) {
      const all = cs.map((c) => ({ ...c }));
      const own: TextChange[] = [];
      // (from the end, so that a place in what a change writes is not moved by a later one)
      for (const { at, insert } of [...signs].sort((a, b) => b.at - a.at)) {
        const k = spans.findIndex((s) => at >= s.from && at <= s.to);
        if (k < 0) {
          const from = before(at);
          own.unshift({ from, to: from, insert });
          continue;
        }
        const i = at - spans[k].from;
        const written = all[k].insert;
        all[k].insert = written.slice(0, i) + insert + written.slice(i);
      }
      return inOrder([...own, ...all]);
    },
  };
}
