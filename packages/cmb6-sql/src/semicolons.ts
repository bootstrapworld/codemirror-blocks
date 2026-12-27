import type { SyntaxNode } from "@lezer/common";
import type { TextChange } from "@bootstrapworld/cm6-blocks";
import { parser } from "./parser";

/** the grammar's statements: each is a child of the top, with its `;` inside it */
export const STATEMENTS = new Set(
  "SelectStatement InsertStatement UpdateStatement DeleteStatement CreateTableStatement DropTableStatement".split(
    " "
  )
);

const isComment = (n: SyntaxNode): boolean => /Comment$/.test(n.name);

/** is `statement` without the `;` it needs: another one (or something) follows it? */
export function unterminated(statement: SyntaxNode): boolean {
  if (statement.getChild(";")) return false;
  let next = statement.nextSibling;
  while (next && isComment(next)) next = next.nextSibling;
  return !!next && next.name !== ";";
}

/**
 * `changes` (non-overlapping, any order) are about to be made to `text`: the same changes, with a `;` added after every statement that
 * they would leave without one in front of another statement (a statement moved or written after the last one, which needs none).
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
  const added: number[] = []; // where in the result a `;` goes
  for (let n = parser.parse(out).topNode.firstChild; n; n = n.nextSibling)
    // (not inside a word that an error cuts, `(.SELECT b)` read as two statements: a statement that is put after another does not touch it)
    if (STATEMENTS.has(n.name) && unterminated(n) && !/\w/.test(out[n.to]))
      added.push(n.to);
  const result = cs.map((c) => ({ ...c }));
  const extra: TextChange[] = [];
  // (from the end, so that an earlier place in an inserted text is not moved by a later one)
  for (const p of added.reverse()) {
    const k = spans.findIndex((s) => p >= s.from && p <= s.to);
    if (k >= 0) {
      const o = p - spans[k].from;
      const insert = result[k].insert;
      result[k].insert = insert.slice(0, o) + ";" + insert.slice(o);
      continue;
    }
    let delta = 0;
    for (let i = 0; i < cs.length; i++)
      if (spans[i].to <= p)
        delta += cs[i].insert.length - (cs[i].to - cs[i].from);
    extra.push({ from: p - delta, to: p - delta, insert: ";" });
  }
  return [...extra, ...result].sort((a, b) => a.from - b.from || a.to - b.to);
}
