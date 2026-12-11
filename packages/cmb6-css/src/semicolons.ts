import { parser } from "@lezer/css";
import type { TextChange } from "@bootstrapworld/cm6-blocks";

/**
 * CSS keeps `;` BETWEEN the declarations of a rule, outside their blocks. `changes` (non-overlapping, any order) are about to be made
 * to `text`; at either end of a change this gives, as changes of the same text, what the result needs:
 *  - a `;` that is left with nothing before it (`{ ;`, `;;`, `};`) is removed (with its line, when it is alone on it);
 *  - a `;` is added between a declaration (or `@import ...`) and what follows it (without it, `a: b` and `c: d` are one broken rule).
 *    Not where the change is inside a value with braces (`--a: 1px { }`): there a `;` would cut the value in two.
 */
export function semicolonChanges(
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
  const masked = mask(out);
  const added = new Map<number, number>(); // where in the result a `;` goes -> the change that asks for it
  const cut: [number, number][] = []; // what of the result goes
  const isCut = (i: number): boolean => cut.some(([a, b]) => i >= a && i < b);
  /** the first significant character at or after `i` (the result's length: none) */
  const next = (i: number): number => {
    while (i < masked.length && (/\s/.test(masked[i]) || isCut(i))) i++;
    return i;
  };
  const prev = (i: number): number => {
    while (i >= 0 && (/\s/.test(masked[i]) || isCut(i))) i--;
    return i;
  };
  const check = (b: number, change: number): void => {
    // a stray `;` here, or just before here (the change left it behind)
    let from = b;
    const back = prev(b - 1);
    if (back >= 0 && masked[back] === ";") from = back;
    for (let q = next(from); masked[q] === ";"; q = next(q + 1)) {
      const p = prev(q - 1);
      if (p >= 0 && !"{;}".includes(masked[p])) continue; // (the one that ends a declaration)
      cut.push(lineOf(masked, q));
    }
    const q = next(b);
    const p = prev(b - 1);
    if (p < 0 || q >= masked.length) return;
    if ("{};,:(".includes(masked[p]) || ";},{)".includes(masked[q])) return;
    if (!/\s/.test(out.slice(p + 1, q)) && q !== p + 1) return;
    if (endsStatement(masked, p) && startsStatement(masked, q))
      added.set(p + 1, change);
  };
  spans.forEach((s, i) => {
    check(s.from, i);
    check(s.to, i);
  });
  // as changes of the old text: inside an inserted text, or back where it was
  const grown = new Map<
    number,
    { from: number; to: number; insert: string }[]
  >();
  const extra: TextChange[] = [];
  const widened = new Map<number, [number, number]>(); // deletion -> more before, more after
  const fix = (from: number, to: number, insert: string): void => {
    const k = spans.findIndex((s) =>
      from === to ? from > s.from && from <= s.to : from >= s.from && to <= s.to
    );
    if (k >= 0) {
      const o = spans[k].from;
      grown.set(k, [
        ...(grown.get(k) ?? []),
        { from: from - o, to: to - o, insert },
      ]);
      return;
    }
    // (a line that goes with a `;` on it, where text was just cut: that change takes it too)
    const cutAt = spans.findIndex(
      (s) => s.from === s.to && s.from >= from && s.from <= to
    );
    if (cutAt >= 0 && !insert) {
      const s = spans[cutAt].from;
      // (two lines can go with the same change: it takes both)
      const [before, after] = widened.get(cutAt) ?? [0, 0];
      widened.set(cutAt, [Math.max(before, s - from), Math.max(after, to - s)]);
      return;
    }
    // (any other cut that straddles a change: left alone)
    if (spans.some((s) => from < s.to && to > s.from)) return;
    let delta = 0;
    for (let i = 0; i < cs.length; i++)
      if (spans[i].to <= from)
        delta += cs[i].insert.length - (cs[i].to - cs[i].from);
    extra.push({ from: from - delta, to: to - delta, insert });
  };
  const braced = added.size ? bracedValues(text) : [];
  for (const [f, i] of added)
    if (!braced.some(([a, b]) => cs[i].from > a && cs[i].to <= b))
      fix(f, f, ";");
  for (const [a, b] of merged(cut)) fix(a, b, "");
  return [
    ...extra,
    ...cs.map((c, i) => {
      let insert = c.insert;
      for (const g of (grown.get(i) ?? []).sort((a, b) => b.from - a.from))
        insert = insert.slice(0, g.from) + g.insert + insert.slice(g.to);
      const [before, after] = widened.get(i) ?? [0, 0];
      return { from: c.from - before, to: c.to + after, insert };
    }),
  ].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** the declarations of `text` whose value has braces in it, as [from, to] */
function bracedValues(text: string): [number, number][] {
  const out: [number, number][] = [];
  parser.parse(text).iterate({
    enter: (n) => {
      const d = n.name === "BracedValue" ? n.node.parent : null;
      if (d) out.push([d.from, d.to]);
    },
  });
  return out;
}

/** what a block of a rule's body (or of the top level) ends with when another follows it: a declaration and a bare `@import` need `;` */
export function terminator(block: string): string {
  const said = mask(block).trim();
  if (said.endsWith(";")) return "";
  if (/^--[\w-]*\s*:/.test(said)) return ";";
  return !said.endsWith("}") && /^(@|-?[\w-]+\s*:)/.test(said) ? ";" : "";
}

/** `text` with comments blanked and the insides of strings and `url(...)` made letters, so that no sign in them counts */
function mask(text: string): string {
  return text.replace(
    /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|(?<=url\()[^)"']*/gi,
    (m) =>
      m.startsWith("/*") ? m.replace(/[^\n]/g, " ") : "_".repeat(m.length)
  );
}

/** what to cut with the `;` at `i`: its whole line when it is alone on it, else itself */
function lineOf(masked: string, i: number): [number, number] {
  const start = masked.lastIndexOf("\n", i - 1) + 1;
  const end = masked.indexOf("\n", i);
  return end >= 0 && masked.slice(start, end).trim() === ";"
    ? [start, end + 1]
    : [i, i + 1];
}

function merged(spans: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    // (cuts that only touch stay two: each may widen its own change)
    if (last && a < last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** does a declaration, or an `@` statement without a block, end at `p`? */
function endsStatement(masked: string, p: number): boolean {
  let i = p;
  let parens = 0;
  for (; i >= 0; i--) {
    const c = masked[i];
    if (c === ")") parens++;
    else if (c === "(") parens--;
    else if (parens <= 0 && "{};".includes(c)) break;
  }
  const said = masked.slice(i + 1, p + 1).trim();
  if (/^@(import|charset|namespace|layer)\b/i.test(said)) return true;
  return /^(--|-)?[\w-]+\s*:/.test(said) && depth(masked, p) > 0;
}

/** does a declaration, a rule or an `@` rule start at `q`? */
function startsStatement(masked: string, q: number): boolean {
  const rest = masked.slice(q);
  return /^(@|(--|-)?[\w-]+\s*:|[^{};]*\{)/.test(rest);
}

function depth(masked: string, at: number): number {
  let n = 0;
  for (let i = 0; i <= at; i++)
    if (masked[i] === "{") n++;
    else if (masked[i] === "}") n--;
  return n;
}
