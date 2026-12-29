import { parser } from "@lezer/cpp";
import { edited, type Sign, type TextChange } from "@bootstrapworld/cm6-blocks";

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
      // (a comment after it needs no sign: `<< a // c`)
      const code = after
        .replace(/^(\s*(\/\/[^\n]*(\n|$)|\/\*[^]*?\*\/))+/, "")
        .trimStart();
      const isLast = /^[;)]/.test(code);
      const op = /(<<|>>)$/.exec(before)?.[0];
      if (op && (code.startsWith(op) || isLast)) {
        const sign = before.length - op.length;
        const kept = before.slice(0, sign).trimEnd();
        // (the space before the sign stays for the next sign, and a line break also where a line comment ends there: `<< a // c`)
        const line = kept.slice(kept.lastIndexOf("\n") + 1);
        const codeAt = text.length - code.length;
        const goes = cs[i + 1]?.to ?? 0;
        const noted = after !== code && !!text.slice(goes, codeAt).trim();
        const stays = code.startsWith(op) || line.includes("//") || noted;
        if (sign >= prevEnd)
          c.from = Math.max(stays ? sign : kept.length, prevEnd);
        const next = cs[i + 1]?.from ?? text.length;
        c.to = Math.max(c.to, Math.min(text.length - after.length, next));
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
  const after = edited(text, cs);
  const signs: Sign[] = [];
  let out = after.text;
  let count = -1;
  after.spans.forEach(({ from }, i) => {
    const { insert } = after.changes[i];
    if (!insert.trim()) return;
    // (after the last character written, if what follows does not close or end it)
    const at = from + insert.trimEnd().length;
    const p = at + signs.length;
    const q = skipSpace(out, p);
    if (/[;,{([]/.test(out[p - 1]) || /[;,)\]]/.test(out[q] ?? "")) return;
    // (a statement ends its line, or its block: not the blank left for a class's name in `struct ___ {`)
    if (q < out.length && out[q] !== "}" && !out.slice(p, q).includes("\n"))
      return;
    if (/^\s*#/.test(insert)) return;
    if (count < 0) count = errors(out);
    if (!count) return;
    const next = out.slice(0, p) + ";" + out.slice(p);
    const n = errors(next);
    if (n >= count) return;
    out = next;
    count = n;
    signs.push({ at, insert: ";" });
  });
  return after.with(signs);
}
