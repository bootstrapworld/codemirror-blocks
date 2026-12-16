import { parser } from "@lezer/cpp";
import type { TextChange } from "@bootstrapworld/cm6-blocks";

/**
 * What C++ needs of a change so that moving and removing blocks leaves a program:
 *  - a preprocessor directive has a line of its own;
 *  - a value taken out of `cout << a << b` takes its `<<` along;
 *  - a statement written without its `;` gets one where the text would not parse without it.
 * `changes` do not overlap; the result is changes of the same text.
 */
export function cppChanges(
  text: string,
  changes: readonly TextChange[]
): TextChange[] {
  const cs = [...changes]
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .map((c) => ({ ...c }));
  cs.forEach((c, i) => {
    const prevEnd = i ? cs[i - 1].to : 0;
    // a stream's `<<` goes with the value
    if (!c.insert && c.to > c.from) {
      const before = text.slice(0, c.from).trimEnd();
      const after = text.slice(c.to).trimStart();
      const op = /(<<|>>)$/.exec(before)?.[0];
      if (op && (after.startsWith(op) || /^[;)]/.test(after))) {
        const from = before.slice(0, -2).trimEnd().length;
        if (from >= prevEnd) c.from = from;
        if (/^[;)]/.test(after)) c.to += text.slice(c.to).length - after.length;
      }
    }
    // a directive on a line of its own
    if (/^\s*#/.test(c.insert)) {
      const line = text.slice(text.lastIndexOf("\n", c.from - 1) + 1, c.from);
      if (line.trim() && !/^\s*\n/.test(c.insert)) c.insert = "\n" + c.insert;
    }
    if (/(^|\n)\s*#[^\n]*$/.test(c.insert)) {
      const rest = text.slice(c.to);
      if (/^[ \t]*[^ \t\r\n]/.test(rest)) c.insert += "\n";
    }
  });
  return semicolons(text, cs);
}

const skipSpace = (text: string, at: number): number => {
  while (at < text.length && /\s/.test(text[at])) at++;
  return at;
};

function errors(text: string): number {
  let n = 0;
  parser.parse(text).iterate({
    enter: (node) => {
      if (node.type.isError) n++;
    },
  });
  return n;
}

/** `cs`, with a `;` at the end of a change that leaves the program unreadable without one */
function semicolons(text: string, cs: TextChange[]): TextChange[] {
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
  let count = -1;
  spans.forEach((s, i) => {
    const insert = cs[i].insert;
    if (!insert.trim()) return;
    // (after the last character written, if what follows does not close or end it)
    const p = s.from + insert.trimEnd().length;
    const q = skipSpace(out, p);
    if (/[;,{([]/.test(out[p - 1]) || /[;,)\]]/.test(out[q] ?? "")) return;
    // (a statement ends its line, or its block: not the blank left for a class's name in `struct ___ {`)
    if (q < out.length && out[q] !== "}" && !out.slice(p, q).includes("\n"))
      return;
    if (/^\s*#/.test(insert)) return;
    if (count < 0) count = errors(out);
    if (!count) return;
    const k = p - s.from;
    const next = out.slice(0, p) + ";" + out.slice(p);
    const n = errors(next);
    if (n >= count) return;
    out = next;
    count = n;
    cs[i] = { ...cs[i], insert: insert.slice(0, k) + ";" + insert.slice(k) };
    for (let j = i; j < spans.length; j++) {
      spans[j].to++;
      if (j > i) spans[j].from++;
    }
  });
  return cs;
}
