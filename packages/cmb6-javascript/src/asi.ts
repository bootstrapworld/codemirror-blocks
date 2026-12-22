import type { TextChange } from "@bootstrapworld/cm6-blocks";

/**
 * JavaScript with no semicolons: a line that starts with `[`, `(`, a backtick, `+`, `-` or `/` goes on the statement before it (`1` + `[1, 2]` is
 * `1[1, 2]`). `changes` (non-overlapping, any order) are about to be made to `text`; where the result would put such a line after a
 * statement that has no `;`, at either end of a change, this gives the `;` that keeps them apart, as changes of the same text (an insert
 * at the end of the statement, or a `;` added to the end of the text a change inserts).
 */
export function asiChanges(
  text: string,
  changes: readonly TextChange[]
): TextChange[] {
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
  const fixes = new Set<number>(); // where in the result a `;` goes
  const check = (b: number): void => {
    let q = b;
    // (white space and comments: a `//` line or a `/* */` between the statements does not keep the next line's `[` from joining the one before)
    for (;;) {
      while (q < out.length && /\s/.test(out[q])) q++;
      if (out.startsWith("//", q)) {
        const nl = out.indexOf("\n", q);
        q = nl < 0 ? out.length : nl;
      } else if (out.startsWith("/*", q)) {
        const e = out.indexOf("*/", q + 2);
        q = e < 0 ? out.length : e + 2;
      } else break;
    }
    // (and one that starts with `+`, `-` or a `/` (a regular expression) is read as the rest of a sum or a quotient; `++` and `--` are not)
    if (
      q >= out.length ||
      !/^([[(`/]|\+(?!\+)|-(?!-))/.test(out.slice(q, q + 2))
    )
      return;
    let p = q - 1;
    for (;;) {
      while (p >= 0 && /\s/.test(out[p])) p--;
      if (p < 0) return;
      // (a `/* */` comment before the next line: the statement ends before it)
      if (p >= 1 && out[p] === "/" && out[p - 1] === "*") {
        const open = out.lastIndexOf("/*", p - 2);
        if (open >= 0) {
          p = open - 1;
          continue;
        }
      }
      // (a `//` comment on the line is not the end of the statement: the `;` goes before it)
      const ls = out.lastIndexOf("\n", p) + 1;
      const line = out.slice(ls, p + 1);
      const comment = lineCommentAt(line);
      if (comment < 0) break;
      p = ls + comment - 1;
    }
    if (!out.slice(p + 1, q).includes("\n")) return;
    if (/[;{},([:=+\-*/%&|<>?!.^~]/.test(out[p])) return;
    fixes.add(p + 1);
  };
  for (const s of spans) {
    check(s.from);
    check(s.to);
  }
  const extra: TextChange[] = [];
  const grown = new Map<number, [number, string][]>(); // change -> `;` at an offset of its text
  for (const f of [...fixes].sort((a, b) => a - b)) {
    const k = spans.findIndex(
      (s) =>
        s.to > s.from &&
        f > s.from &&
        f <= s.to &&
        !/\S/.test(out.slice(f, s.to))
    );
    if (k >= 0) {
      grown.set(k, [...(grown.get(k) ?? []), [f - spans[k].from, ";"]]);
      continue;
    }
    if (spans.some((s) => f > s.from && f < s.to)) continue; // (inside inserted text: not ours)
    // (in unchanged text: back to where it was)
    let delta = 0;
    for (let i = 0; i < cs.length; i++)
      if (spans[i].to <= f)
        delta += cs[i].insert.length - (cs[i].to - cs[i].from);
    extra.push({ from: f - delta, to: f - delta, insert: ";" });
  }
  return [
    ...extra,
    ...cs.map((c, i) => {
      let insert = c.insert;
      for (const [o] of [...(grown.get(i) ?? [])].reverse())
        insert = insert.slice(0, o) + ";" + insert.slice(o);
      return { ...c, insert };
    }),
  ].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** where a `//` comment starts in a line (after white space or at its start, outside quotes), or -1 */
function lineCommentAt(line: string): number {
  for (let i = line.indexOf("//"); i >= 0; i = line.indexOf("//", i + 1)) {
    if (i > 0 && !/\s/.test(line[i - 1])) continue;
    const before = line.slice(0, i);
    if (['"', "'", "`"].every((q) => (before.split(q).length - 1) % 2 === 0))
      return i;
  }
  return -1;
}
