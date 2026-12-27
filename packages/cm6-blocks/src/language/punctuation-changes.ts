/*
 * An `adjustChanges` for a language whose statements end in a sign that some can do without: Rust's `;` and `,` (not after the last one of a
 * block), PHP's `;` (not before `?>`). A block that is moved or put somewhere else can so end up before another with none.
 */
import type { TextChange } from "../model/types";

export interface PunctuationRules {
  /** how many parse errors `text` has */
  errors(text: string): number;
  /** comments, strings and characters: no sign in them counts */
  skip: RegExp;
  /** the signs to try, in this order */
  signs: string[];
  /** does `after` go on with the statement that ends in `before`, the last character of the line above, although it parses? */
  joins?(before: string, after: string): boolean;
}

/**
 * `changes` (non-overlapping, any order) are about to be made to `text`; at either end of a change this gives, as changes of the same text,
 * the sign that the result needs: one of `signs` where it would have more errors without it, and the first of them where two lines join.
 */
export const punctuationChanges =
  (rules: PunctuationRules) =>
  (text: string, changes: readonly TextChange[]): TextChange[] => {
    const cs = [...changes].sort((a, b) => a.from - b.from || a.to - b.to);
    let out = "";
    let at = 0;
    const spans: { from: number; to: number }[] = []; // each change's text in the result
    for (const c of cs) {
      out += text.slice(at, c.from);
      spans.push({ from: out.length, to: out.length + c.insert.length });
      out += c.insert;
      at = c.to;
    }
    out += text.slice(at);
    const added = fixes(
      rules,
      out,
      spans.flatMap((s) => [s.from, s.to])
    );
    if (!added.length) return cs;
    const grown = new Map<number, { at: number; insert: string }[]>();
    const extra: TextChange[] = [];
    for (const a of added) {
      const k = spans.findIndex((s) => a.at > s.from && a.at <= s.to);
      if (k >= 0) {
        grown.set(k, [
          ...(grown.get(k) ?? []),
          { ...a, at: a.at - spans[k].from },
        ]);
        continue;
      }
      let delta = 0;
      for (let i = 0; i < cs.length; i++)
        if (spans[i].to <= a.at)
          delta += cs[i].insert.length - (cs[i].to - cs[i].from);
      extra.push({ from: a.at - delta, to: a.at - delta, insert: a.insert });
    }
    return [
      ...extra,
      ...cs.map((c, i) => {
        let insert = c.insert;
        for (const g of (grown.get(i) ?? []).sort((a, b) => b.at - a.at))
          insert = insert.slice(0, g.at) + g.insert + insert.slice(g.at);
        return { ...c, insert };
      }),
    ].sort((a, b) => a.from - b.from || a.to - b.to);
  };

/** where in `out` (at or near the `ends` of the changes) a `;` or `,` goes */
function fixes(
  { errors, skip, signs, joins: goesOn }: PunctuationRules,
  out: string,
  ends: number[]
): { at: number; insert: string }[] {
  const masked = mask(out, skip);
  // (the end of what is before and the start of what is after, for each end of a change)
  const places = new Map<number, number>();
  for (const end of ends) {
    let p = end - 1;
    while (p >= 0 && /\s/.test(masked[p])) p--;
    let q = end;
    while (q < masked.length && /\s/.test(masked[q])) q++;
    if (p < 0 || q >= masked.length || q === p + 1) continue;
    if (";,([{".includes(masked[p]) || ")]};,.?".includes(masked[q])) continue;
    places.set(p + 1, q);
  }
  const found: { at: number; insert: string }[] = [];
  let count = -1;
  let now = out;
  let shift = 0;
  for (const [p, q] of [...places].sort((a, b) => a[0] - b[0])) {
    const joins =
      !!goesOn &&
      /\n/.test(out.slice(p, q)) &&
      goesOn(masked[p - 1], masked.slice(q, q + 2));
    if (count < 0) count = errors(now);
    if (!count && !joins) continue;
    for (const insert of joins ? signs.slice(0, 1) : signs) {
      const next = now.slice(0, p + shift) + insert + now.slice(p + shift);
      const n = errors(next);
      if (n < count || (joins && n <= count)) {
        found.push({ at: p, insert });
        now = next;
        count = n;
        shift++;
        break;
      }
    }
  }
  return found;
}

/** `text` with comments made spaces and the insides of strings and characters made letters */
const mask = (text: string, skip: RegExp): string =>
  text.replace(skip, (m) =>
    /^(\/[/*]|#)/.test(m)
      ? m.replace(/[^\n]/g, " ")
      : m[0] + "_".repeat(Math.max(0, m.length - 2)) + m[0]
  );
