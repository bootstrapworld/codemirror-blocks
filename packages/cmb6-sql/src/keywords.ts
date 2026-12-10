/**
 * The keywords of the grammar (sql.grammar), which SQL reads in any case: `select`, `SELECT` and `Select` are one word. The
 * generated parser asks these two functions what term a word is.
 */
import * as terms from "./parser.terms";

const term = (name: string): number =>
  (terms as unknown as Record<string, number>)[name];
const words = (list: string): Map<string, string> =>
  new Map(list.split(" ").map((w) => [w.toLowerCase(), w]));

const RESERVED = words(
  "Select Distinct All From Where Group By Having Order Limit As Join Inner Left Right Full Outer Cross On Using " +
    "Insert Into Values Update Delete Create Table Drop Primary Foreign Unique Default Check References " +
    "And Or Not In Like Between Is Null Exists Case When Then Else End"
);
const CONTEXTUAL = words("Set Key If Offset Asc Desc");

export function specializeKeyword(value: string, _stack?: unknown): number {
  const word = value.toLowerCase();
  if (word === "true" || word === "false") return term("Boolean");
  const name = RESERVED.get(word);
  return name ? term(name) : -1;
}

export function extendKeyword(value: string, _stack?: unknown): number {
  const name = CONTEXTUAL.get(value.toLowerCase());
  return name ? term(name) : -1;
}
