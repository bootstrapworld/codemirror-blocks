import type { SyntaxNode } from "@lezer/common";
import { edited, type TextChange } from "@bootstrapworld/cm6-blocks";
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
  const after = edited(text, changes);
  const { text: out } = after;
  const added: number[] = []; // where in the result a `;` goes
  for (let n = parser.parse(out).topNode.firstChild; n; n = n.nextSibling)
    // (not inside a word that an error cuts, `(.SELECT b)` read as two statements: a statement that is put after another does not touch it)
    if (STATEMENTS.has(n.name) && unterminated(n) && !/\w/.test(out[n.to]))
      added.push(n.to);
  return after.with(added.map((at) => ({ at, insert: ";" })));
}
