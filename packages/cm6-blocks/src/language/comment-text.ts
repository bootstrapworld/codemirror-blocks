/*
 * The text of a comment in two: its words, which a block shows, reads out and edits, and what is around them, which an edit keeps as it was:
 * the signs (those of a doc comment too, `///` and a second star), the blanks beside them, and the star that starts each line of it.
 */
import type { BlockTable } from "./lezer";
import { blockCommentOf, blockSigns } from "./writing";

type CommentTable = Pick<BlockTable, "lineComment" | "syntax">;

export interface CommentParts {
  /** the signs of a block comment, without those of a doc comment; undefined for a comment that has only a sign before it */
  signs?: [string, string];
  /** what is before the words, `signs` not counted */
  before: string;
  words: string;
  after: string;
  /** what starts each further line of a comment of several lines, before its words; undefined: it is on one line */
  margin?: string;
}

/** the block comments of a language whose table does not say how it writes them */
const COMMON: [string, string][] = [
  ["#|", "|#"],
  ["/*", "*/"],
  ["<!--", "-->"],
];

/** the signs around `raw`, when it is a block comment */
function signsAround(
  table: CommentTable,
  raw: string
): [string, string] | undefined {
  const own = blockSigns(table.syntax, raw);
  return (own ? [own] : COMMON).find(
    ([open, close]) =>
      raw.length >= open.length + close.length &&
      raw.startsWith(open) &&
      raw.endsWith(close)
  );
}

/** the sign before a comment that nothing closes: the table's own, or one of the common ones when it is longer (`;;;`, `///`, `//!`, `#;`) */
function signBefore(table: CommentTable, raw: string): string {
  const own = table.lineComment ?? "";
  const common = /^(?:\/\/+!?(?:<(?=\s))?|#;|;+|#+|--+)/.exec(raw)?.[0] ?? "";
  return raw.startsWith(own) && own.length > common.length ? own : common;
}

export function commentParts(table: CommentTable, raw: string): CommentParts {
  const signs = signsAround(table, raw);
  if (!signs) {
    const sign = signBefore(table, raw);
    const words = raw.slice(sign.length).trim();
    if (!words) return { before: sign + " ", words, after: "" };
    const at = raw.indexOf(words, sign.length);
    return {
      before: raw.slice(0, at),
      words,
      after: raw.slice(at + words.length),
      margin: raw.includes("\n") ? "" : undefined,
    };
  }
  const inner = raw.slice(signs[0].length, raw.length - signs[1].length);
  // (a doc comment, `/** a */` and `/*! a */`, and one in a row of stars)
  const starry = signs[0] === "/*";
  const doc = (starry && /^(?:\*+|!)(?:<(?=\s))?/.exec(inner)?.[0]) || "";
  const rest = inner.slice(doc.length);
  const stars = (starry && /\*+$/.exec(rest)?.[0]) || "";
  const lines = rest.slice(0, rest.length - stars.length).split("\n");
  const further = lines.slice(1).filter((l) => l.trim());
  const starred =
    starry && further.length > 0 && further.every((l) => /^[ \t]*\*/.test(l));
  /** what a line starts with that is no word: the star, and one blank after it */
  const marginOf = (line: string): string =>
    starred ? /^[ \t]*(?:\*[ \t]?)?/.exec(line)![0] : "";
  const texts = lines.map((l, i) => (i ? l.slice(marginOf(l).length) : l));
  const withText = lines.find((_, i) => i > 0 && texts[i].trim());
  const first = texts.findIndex((t) => t.trim());
  if (first < 0)
    return { signs, before: doc + " ", words: "", after: " " + stars };
  let last = texts.length - 1;
  while (!texts[last].trim()) last--;
  const words = texts
    .slice(first, last + 1)
    .join("\n")
    .trim();
  /** where line `i` starts in `inner` */
  const startOf = (i: number): number =>
    lines.slice(0, i).reduce((at, l) => at + l.length + 1, doc.length);
  const blanks = (s: string): number => s.length - s.trimStart().length;
  const from =
    startOf(first) +
    (lines[first].length - texts[first].length) +
    blanks(texts[first]);
  const to = startOf(last) + lines[last].trimEnd().length;
  return {
    signs,
    before: inner.slice(0, from),
    words,
    after: inner.slice(to),
    margin:
      lines.length > 1
        ? marginOf(withText ?? `${further[0] ?? ""} `)
        : undefined,
  };
}

/** the words of a comment, without its signs */
export const wordsOf = (table: CommentTable, raw: string): string =>
  commentParts(table, raw).words;

/** `text` as the words of a comment: on one line, or on several where the comment `parts` are of is */
function tidy(text: string, parts: CommentParts): string {
  if (parts.margin === undefined) return text.replace(/\s+/g, " ").trim();
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .join("\n")
    .trim();
}

/**
 * The comment `raw` with other words in it: everything around them stays as it is. Words that would not be all of the comment then (what
 * `#;` comments out is one expression, `--` before `[[` opens another comment) get blanks around them, or else the signs of the language's
 * own block comment. `isComment`: is a text one comment and nothing else?
 */
export function withWords(
  table: CommentTable,
  raw: string,
  text: string,
  isComment: (source: string) => boolean
): string {
  const parts = commentParts(table, raw);
  const words = tidy(text, parts);
  if (words === tidy(parts.words, parts)) return raw;
  const { signs, before, after, margin } = parts;
  const oneLine = words.replace(/\s+/g, " ");
  const block = (
    of: [string, string],
    w: string,
    around?: [string, string]
  ): string => blockCommentOf(table.syntax, of, w, isComment, around);
  const own = table.syntax?.blockComment;
  const lined = words
    .split("\n")
    .map((l, i) => (i ? (margin ?? "") + l : l).trimEnd())
    .join("\n");
  const ways = signs
    ? [() => block(signs, lined, [before, after]), () => block(signs, lined)]
    : [
        () => before + lined + after,
        () => `${signBefore(table, raw)} ${oneLine}`,
        ...(own ? [() => block(own, oneLine)] : []),
      ];
  // (a comment that is none when it is read alone, as in XML, tells nothing: it is written as it was)
  if (!isComment(raw)) return ways[0]();
  for (const way of ways) {
    const next = way();
    if (isComment(next)) return next;
  }
  return ways[0]();
}
