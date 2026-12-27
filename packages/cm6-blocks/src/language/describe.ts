/*
 * What a block says of itself: the small template language of a table's `describe` (`BlockRow.describe`: `${slot}`, `${slot.length|one|many}`,
 * `[?slot: text]`), and what a block with no template reads as.
 */
import { messagesOf } from "../feedback/messages";
import type { BNode } from "../model/types";
import type { BlockTable } from "./lezer";

/** the words and signs of a block's own text that nothing else says (`Slot.words`, `BNode.tail`) */
const wordsOf = (node: BNode): string =>
  [...node.slots.flatMap((s) => [s.words, ...(s.among ?? [])]), node.tail]
    .filter(Boolean)
    .join(" ");

/** what a screen reader says of `node`, a block of the table's language */
export function describeNode(table: BlockTable, node: BNode): string {
  const key = node.rowKey;
  const row = key ? table.nodes[key] : undefined;
  const label =
    row?.label ??
    (node.kind === "error"
      ? (table.words?.unparsed ?? "unparsed text")
      : node.kind);
  const short = (c: BNode): string => {
    const t = (c.value ?? c.src ?? c.kind).replace(/\s+/g, " ").trim();
    return t.length > 28 ? t.slice(0, 27) + "..." : t;
  };
  if (row?.describe) {
    const said = row.describe
      // `[?slot: text]`: the text only when the slot has blocks (`${name}[?ann:, a ${ann}]`: "x, a Number")
      .replace(/\[\?(\w+):([^\]]*)\]/g, (_m, name: string, text: string) =>
        (name === "words" && wordsOf(node)) ||
        node.slots
          .find((q) => q.name === name)
          ?.nodes.some((q) => q.kind !== "comment")
          ? text
          : ""
      )
      .replace(
        /\$\{(\w+)(\.length|\.describe|\.and|\.bare|\.spaced|\.aliased|\.header|\.joined|\.colons)?(?:\|([^|}]*)\|([^}]*))?\}/g,
        (_m, name: string, len?: string, one?: string, many?: string) => {
          const sl = node.slots.find((q) => q.name === name);
          if (!sl)
            return name === "value"
              ? (node.value ?? "")
              : name === "keyword"
                ? (node.keyword ?? "")
                : name === "words"
                  ? wordsOf(node)
                  : "";
          const nodes = sl.nodes.filter((q) => q.kind !== "comment");
          if (len === ".length")
            return (
              nodes.length +
              (one !== undefined ? " " + (nodes.length === 1 ? one : many) : "")
            );
          // `.describe`: what each block says of itself (a block inside a block); `.and`: "a, b and c", as the old editor lists identifiers
          // `.bare`: the text of each without the quotes around it (a string read aloud)
          if (len === ".bare")
            return nodes
              .map((q) => short(q).replace(/^(["'])(.*)\1$/s, "$2"))
              .join(", ");
          if (len === ".describe")
            return nodes.map((q) => describeNode(table, q)).join(", ");
          // `.spaced`: parts that follow one another as words, "i < 3" (a refinement, `is%(f)`, says what it is)
          if (len === ".spaced")
            return nodes
              .map((q) =>
                q.kind === "refine" ? describeNode(table, q) : short(q)
              )
              .join(" ");
          // `.aliased`: a list with the word "as" among its blocks, "a as b, c as d"
          if (len === ".aliased")
            return nodes
              .map(short)
              .join(", ")
              .replace(/, as, /g, " as ");
          // `.header`: the clauses of a `for (...;...;...)`, each without the semicolon that ends it
          if (len === ".header")
            return nodes.map((q) => short(q).replace(/;$/, "")).join(", ");
          // `.colons|word|`: the parts of a slice, "1 colon 2, 3": the word where a colon is, commas between the rest
          if (len === ".colons")
            return nodes.reduce((soFar, q, i) => {
              const colon = short(q) === ":";
              const comma =
                i > 0 && !colon && short(nodes[i - 1]) !== ":" ? "," : "";
              return `${soFar}${comma}${i ? " " : ""}${colon ? one?.trim() : short(q)}`;
            }, "");
          // `.joined|word|`: with the word between that the blocks leave out, "E from x"
          if (len === ".joined") return nodes.map(short).join(one ?? " ");
          if (len === ".and")
            return nodes.length < 2
              ? nodes.map(short).join("")
              : nodes.slice(0, -1).map(short).join(", ") +
                  (table.words?.and ?? messagesOf(table.messages).and) +
                  short(nodes[nodes.length - 1]);
          return nodes.map(short).join(", ");
        }
      )
      .replace(/:\s*$/, "");
    // (a block whose parts are all empty, as in a half-typed program, still says what it is)
    return said.trim() || label;
  }
  // a value reads as the value first and then what it is: "1, a number"
  if (node.slots.length === 0)
    return node.value
      ? table.words?.leaf
        ? table.words.leaf(node.value, label)
        : `${node.value}, ${withArticle(label)}`
      : label;
  const parts = node.slots
    .map(
      (s) => `${s.nodes.filter((q) => q.kind !== "comment").length} ${s.name}`
    )
    .join(", ");
  return table.words?.compound
    ? table.words.compound(label, parts)
    : `${label} with ${parts}`;
}

/** "a number", "an operator" ("a" before the sounds of "u" as in "unary" and "o" as in "one") */
function withArticle(label: string): string {
  return (
    (/^[aeiou]/i.test(label) && !/^(uni|use|one)/i.test(label) ? "an " : "a ") +
    label
  );
}
