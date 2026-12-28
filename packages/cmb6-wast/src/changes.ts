/*
 * An instruction written without parentheses (`local.get 0`) can stand in a body, but not among the operands of one that has them:
 * `(i32.add local.get 0)` has to be `(i32.add (local.get 0))`.
 */
import type { SyntaxNode } from "@lezer/common";
import { edited, type BlockTable } from "@bootstrapworld/cm6-blocks";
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
  const { changes: order, text: now, spans } = edited(text, changes);
  const tree = parser.parse(now);
  return order.map((c, i) => {
    const { from, to } = spans[i];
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
