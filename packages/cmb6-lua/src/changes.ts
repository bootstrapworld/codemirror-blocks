// What Lua needs added to a change so that it does not change the meaning of what is around it:
//  - a call written without parentheses (`print"hi"`, `f{1}`) gets them when its argument is taken out, joined by another, or
//    replaced by something that is not a string or a table (`f"x"` must not become `f1`);
//  - `-` before a value that starts with `-` is a comment, and `[` before a `[[long string]]` is the start of one.
import type { TextChange } from "@bootstrapworld/cm6-blocks";
import { parser } from "./parser";

/** the argument of each call that has no parentheses, with where the called value ends */
function bareArguments(
  text: string
): { func: number; from: number; to: number }[] {
  const out: { func: number; from: number; to: number }[] = [];
  parser.parse(text).iterate({
    enter(n) {
      if (n.name !== "Arguments" || text[n.from] === "(") return;
      let before = n.node.prevSibling;
      while (before && /Comment$/.test(before.name))
        before = before.prevSibling;
      if (before) out.push({ func: before.to, from: n.from, to: n.to });
    },
  });
  return out;
}

/** can `text` stand after a name with no parentheses, as it is? */
function standsAlone(text: string): boolean {
  const top = parser.parse(`f${text}`).topNode.firstChild;
  const args = top?.name === "CallExpression" && top.getChild("Arguments");
  return !!args && args.from === 1 && args.to === 1 + text.length;
}

function parenthesized(
  text: string,
  changes: readonly TextChange[]
): TextChange[] {
  const out = changes.map((c) => ({ ...c }));
  const added: TextChange[] = [];
  for (const a of bareArguments(text))
    for (const c of out) {
      // (a change inside the literal, or one that does not reach it, is none of ours)
      if (c.to < a.from || c.from > a.to) continue;
      if (c.from > a.from && c.to < a.to) continue;
      if (c.from <= a.from && c.to >= a.to) {
        // the argument goes, or another takes its place
        const value = c.insert.trim();
        if (!value) {
          if (c.from < a.func) continue;
          c.insert = "()";
          // (`print "s"` becomes `print()`)
          if (!text.slice(a.func, c.from).trim()) c.from = a.func;
        } else if (c.from >= a.func && !standsAlone(value))
          c.insert = `(${c.insert})`;
      } else if (
        c.from === c.to &&
        (c.from === a.from || c.from === a.to) &&
        // (what is written there can also be the statement after the call, or belong to the list that the call ends: `return f"x", 2`)
        c.list?.name === "args" &&
        c.list.owner.to === a.to
      ) {
        // another argument is put beside it
        if (c.from === a.from) {
          c.insert = "(" + c.insert;
          added.push({ from: a.to, to: a.to, insert: ")" });
        } else {
          c.insert = c.insert + ")";
          added.push({ from: a.from, to: a.from, insert: "(" });
        }
      }
    }
  return [...out, ...added].sort((a, b) => a.from - b.from || a.to - b.to);
}

const JOINS: [string, string][] = [
  ["-", "-"],
  ["[", "["],
  ["]", "]"],
];

/** `changes` (non-overlapping, any order) are about to be made to `text`: the same changes, with what Lua needs added */
export function luaChanges(
  text: string,
  changes: readonly TextChange[]
): TextChange[] {
  return parenthesized(text, changes).map((c) => {
    let { insert } = c;
    if (!insert) return c;
    const before = text[c.from - 1] ?? "";
    const after = text[c.to] ?? "";
    for (const [a, b] of JOINS) {
      if (before === a && insert.startsWith(b)) insert = " " + insert;
      if (insert.endsWith(a) && after === b) insert = insert + " ";
    }
    return insert === c.insert ? c : { ...c, insert };
  });
}
