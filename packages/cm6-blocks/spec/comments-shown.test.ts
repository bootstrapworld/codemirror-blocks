/*
 * No comment is hidden. A comment is put into every gap of the sample programs of every language, and between the brackets of every list of them
 * with its blocks taken out. Each has to be seen somewhere: as a block, as the comment of a block, in the text of a block that is drawn as text, or
 * outside every block, where the text is on the page as it is (`#endif /* c *\/` in C++).
 */
import type { Parser } from "@lezer/common";
import { createComments } from "../src/editor/comments";
import { isDamage, lezerLanguage } from "../src/language/lezer";
import type { BNode, Slot } from "../src/model/types";
import { LANGUAGES } from "./languages";

const WORD = "zebra";
const PAIRS =
  /\[[^[\](){}]*\]|\([^[\](){}]*\)|\{[^[\](){}]*\}|\([^()]*\)|\{[^{}]*\}/g;

/** the programs of a language, each with the gaps to try; undefined: all of them */
function programs(l: (typeof LANGUAGES)[number]): Map<string, number[] | null> {
  const out = new Map<string, number[] | null>();
  const whole = [l.sample, l.constructs, ...l.steps.start, ...l.steps.snippets];
  for (const text of whole) out.set(text, null);
  for (const text of whole)
    for (const m of text.matchAll(PAIRS)) {
      const open = m.index + 1;
      const bare = text.slice(0, open) + text.slice(m.index + m[0].length - 1);
      if (!out.has(bare)) out.set(bare, [open]);
    }
  return out;
}

test.each(LANGUAGES.filter((l) => l.id !== "json").map((l) => [l.id, l]))(
  "%s",
  (_, l) => {
    const { table } = l;
    const parser = l.parser as Parser;
    const language = lezerLanguage(parser as never, table);
    const signs = table.syntax?.blockComment;
    const forms = [
      ...(signs ? [`${signs[0]} ${WORD} ${signs[1]}`] : []),
      ...(table.lineComment ? [`${table.lineComment} ${WORD}\n`] : []),
    ];
    const hidden: string[] = [];
    let seen = 0;
    /** is the word in the comment of a block, in a comment block, in a block that is all text, or in none? */
    const isShown = (roots: BNode[], text: string): boolean => {
      const all = { kind: "program", from: 0, to: text.length } as BNode;
      const top: Slot = {
        name: "roots",
        kind: "list",
        owner: all,
        nodes: roots,
      };
      const { commentsOf } = createComments({
        table,
        parser,
        text: () => text,
        parentOf: (n) => n.parent ?? (n === all ? null : all),
        slotOf: (n) => n.slot ?? (n === all || n.id === -1 ? null : top),
      });
      const at = text.indexOf(WORD);
      const has = (n: BNode): boolean => n.from <= at && at < n.to;
      const look = (n: BNode): boolean =>
        (has(n) && (!n.slots.length || n.slots.some((s) => s.pieces))) ||
        commentsOf(n).some(has) ||
        n.slots.some((s) => s.nodes.some(look));
      return !roots.some(has) || roots.some(look);
    };
    for (const [program, gaps] of programs(l)) {
      const places = new Set(gaps);
      if (!gaps)
        parser.parse(program).iterate({
          enter: (n) => void places.add(n.from).add(n.to),
        });
      for (const at of places)
        for (const form of forms) {
          const pad = gaps ? "" : " ";
          const text =
            program.slice(0, at) + pad + form + pad + program.slice(at);
          const tree = parser.parse(text);
          let isOne = false;
          let bad = false;
          tree.iterate({
            enter(n) {
              bad ||= isDamage(table, n, text);
              isOne ||=
                table.nodes[n.name]?.kind === "comment" &&
                text.slice(n.from, n.to).includes(WORD);
            },
          });
          if (bad || !isOne) continue;
          seen++;
          if (!isShown(language.fromTree(tree, text), text)) hidden.push(text);
        }
    }
    expect(hidden).toEqual([]);
    expect(seen).toBeGreaterThan(100);
  }
);
