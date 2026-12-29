import { edited, type TextChange } from "@bootstrapworld/cm6-blocks";

/** what differs between the languages of style sheets (CSS, and Sass in `cmb6-sass`) */
export interface SemicolonRules {
  /** its comments, its strings and `url(...)`, as a regular expression that has all of them: no sign in them counts */
  skip: RegExp;
  /** is a match of `skip` a comment? */
  isComment(match: string): boolean;
  /** the start of an `@` statement that can be without a block, and then ends in `;` */
  bare: RegExp;
  /** the start of a declaration */
  declaration: RegExp;
  /** can this declaration be outside a rule (Sass's `$a: 1`)? */
  outside(declaration: string): boolean;
  /** the declarations of a text whose value has braces in it, as [from, to] */
  bracedValues(text: string): [number, number][];
}

/** the `adjustChanges` and the `terminator` of a style sheet language */
export function semicolons(rules: SemicolonRules): {
  changes(text: string, changes: readonly TextChange[]): TextChange[];
  terminator(block: string): string;
} {
  return {
    changes: (text, changes) => semicolonChanges(rules, text, changes),
    terminator: (block) => terminator(rules, block),
  };
}

/**
 * CSS keeps `;` BETWEEN the declarations of a rule, outside their blocks. `changes` (non-overlapping, any order) are about to be made
 * to `text`; at either end of a change this gives, as changes of the same text, what the result needs:
 *  - a `;` that is left with nothing before it (`{ ;`, `;;`, `};`) is removed (with its line, when it is alone on it);
 *  - a `;` is added between a declaration (or `@import ...`) and what follows it (without it, `a: b` and `c: d` are one broken rule).
 *    Not where the change is inside a value with braces (`--a: 1px { }`): there a `;` would cut the value in two.
 */
function semicolonChanges(
  rules: SemicolonRules,
  text: string,
  changes: readonly TextChange[]
): TextChange[] {
  const { changes: cs, text: out, spans, before } = edited(text, changes);
  const masked = mask(rules, out);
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
      cut.push(lineOf(out, q));
    }
    const q = next(b);
    const p = prev(b - 1);
    if (p < 0 || q >= masked.length) return;
    if ("{};,:(".includes(masked[p]) || ";},{)".includes(masked[q])) return;
    if (!/\s/.test(out.slice(p + 1, q)) && q !== p + 1) return;
    if (endsStatement(rules, masked, p) && startsStatement(rules, masked, q))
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
    // (a line that goes with a `;` on it, where text was just cut: that change takes it too. With two cuts on the line, a declaration and the
    // comment after its `;`, each takes what is up to the next)
    const cutsAt = spans.flatMap((s, i) =>
      s.from === s.to && s.from >= from && s.from <= to ? [i] : []
    );
    if (cutsAt.length && !insert) {
      cutsAt.forEach((i, nth) => {
        const s = spans[i].from;
        const end = nth + 1 < cutsAt.length ? spans[cutsAt[nth + 1]].from : to;
        // (two lines can go with the same change: it takes both)
        const [left, right] = widened.get(i) ?? [0, 0];
        widened.set(i, [
          nth ? left : Math.max(left, s - from),
          Math.max(right, end - s),
        ]);
      });
      return;
    }
    // (any other cut that straddles a change: left alone)
    if (spans.some((s) => from < s.to && to > s.from)) return;
    extra.push({ from: before(from), to: before(from) + to - from, insert });
  };
  const braced = added.size ? rules.bracedValues(text) : [];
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
      const [left, right] = widened.get(i) ?? [0, 0];
      return { from: c.from - left, to: c.to + right, insert };
    }),
  ].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** what a block of a rule's body (or of the top level) ends with when another follows it: a declaration and a bare `@import` need `;` */
function terminator(rules: SemicolonRules, block: string): string {
  const said = mask(rules, block).trim();
  if (said.endsWith(";")) return "";
  if (/^--[\w-]*\s*:/.test(said)) return ";";
  return !said.endsWith("}") &&
    (said.startsWith("@") || rules.declaration.test(said))
    ? ";"
    : "";
}

/** `text` with comments blanked and the insides of strings and `url(...)` made letters, so that no sign in them counts */
const mask = ({ skip, isComment }: SemicolonRules, text: string): string =>
  text.replace(skip, (m) =>
    isComment(m) ? m.replace(/[^\n]/g, " ") : "_".repeat(m.length)
  );

/**
 * What to cut with the `;` at `i` of `text`: its whole line when it is alone on it. A comment beside it stays (`; /* c *\/`), and where the `;`
 * started the line the comment takes its place.
 */
function lineOf(text: string, i: number): [number, number] {
  const start = text.lastIndexOf("\n", i - 1) + 1;
  const end = text.indexOf("\n", i);
  if (text.slice(start, i).trim()) return [i, i + 1];
  if (end >= 0 && !text.slice(i + 1, end).trim()) return [start, end + 1];
  return [i, i + 1 + /^[ \t]*/.exec(text.slice(i + 1))![0].length];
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
function endsStatement(
  rules: SemicolonRules,
  masked: string,
  p: number
): boolean {
  let i = p;
  let parens = 0;
  for (; i >= 0; i--) {
    const c = masked[i];
    if (c === ")") parens++;
    else if (c === "(") parens--;
    else if (parens <= 0 && "{};".includes(c)) break;
  }
  const said = masked.slice(i + 1, p + 1).trim();
  if (rules.bare.test(said)) return true;
  return (
    rules.declaration.test(said) &&
    (rules.outside(said) || depth(masked, p) > 0)
  );
}

/** does a declaration, a rule or an `@` rule start at `q`? */
function startsStatement(
  rules: SemicolonRules,
  masked: string,
  q: number
): boolean {
  const rest = masked.slice(q);
  // (`(1px) {`, `{` and `using ($x) {` go on with Sass's `@include a`)
  return (
    /^(@|(?!using\s*\()[^{};()][^{};]*\{)/.test(rest) ||
    rules.declaration.test(rest)
  );
}

function depth(masked: string, at: number): number {
  let n = 0;
  for (let i = 0; i <= at; i++)
    if (masked[i] === "{") n++;
    else if (masked[i] === "}") n--;
  return n;
}
