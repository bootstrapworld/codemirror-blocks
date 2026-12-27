/*
 * An instruction written without parentheses (`local.get 0`) can stand in a body, but not among the operands of one that has them:
 * `(i32.add local.get 0)` has to be `(i32.add (local.get 0))`.
 */
import type { SyntaxNode } from "@lezer/common";
import type { BlockTable, TextChange } from "@bootstrapworld/cm6-blocks";
import { parser } from "./parser";

/** does `form` take instructions as operands? */
const takesOperands = (form: SyntaxNode | null, text: string): boolean => {
  if (form?.name !== "Form") return false;
  const word = form.firstChild?.nextSibling;
  return (
    word?.name === "Op" ||
    (word?.name === "FormWord" && text.slice(word.from, word.to) === "if")
  );
};

export const adjustChanges: NonNullable<BlockTable["adjustChanges"]> = (
  text,
  changes
) => {
  const order = [...changes].sort((a, b) => a.from - b.from || a.to - b.to);
  let now = "";
  let end = 0;
  const starts = new Map<TextChange, number>();
  for (const c of order) {
    now += text.slice(end, c.from);
    starts.set(c, now.length);
    now += c.insert;
    end = c.to;
  }
  now += text.slice(end);
  const tree = parser.parse(now);
  return changes.map((c) => {
    const from = starts.get(c)!;
    const to = from + c.insert.length;
    const signs: [number, string][] = [];
    if (c.insert.trim())
      tree.iterate({
        from,
        to,
        enter: (n) => {
          if (n.name !== "Instruction" || n.from < from || n.to > to) return;
          if (takesOperands(n.node.parent, now))
            signs.push([n.from - from, "("], [n.to - from, ")"]);
        },
      });
    const insert = signs.reduceRight(
      (s, [at, sign]) => s.slice(0, at) + sign + s.slice(at),
      c.insert
    );
    return insert === c.insert ? c : { ...c, insert };
  });
};
