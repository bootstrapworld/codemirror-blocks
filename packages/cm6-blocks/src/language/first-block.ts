/*
 * How the FIRST block of a list with no brackets of its own is written (`first` of a slot in a `BlockTable`): with the signs or the word the
 * list needs. It comes right after the part of the block that is before the list. For a list whose sign is a plain `before`, nothing is said.
 */
export type First = (snippet: string) => string;

/** between signs, if it is not: the `<T>` of `struct P<T>`, the `(B)` of Python's `class A(B):` */
export const between =
  (open: string, close: string): First =>
  (snippet) =>
    snippet.startsWith(open) && snippet.endsWith(close)
      ? snippet
      : open + snippet + close;

/** after a space: what `return` returns */
export const afterSpace: First = (snippet) => " " + snippet;

/** after a word, that may be a part of what is written already: `where T: Clone`, Java's `extends B` */
export const afterWord = (word: string): First => {
  const starts = new RegExp(`^${word}\\b`);
  return (snippet) =>
    " " + (starts.test(snippet) ? snippet : `${word} ${snippet}`);
};

/** after a sign, if it is not: C#'s `: B`, the `-> T` of a C++ lambda */
export const afterSign =
  (sign: string): First =>
  (snippet) =>
    " " + (snippet.startsWith(sign) ? snippet : `${sign} ${snippet}`);

/** after `else`, in braces, but for another `if` and what has braces already; `end`: what ends a statement in there (`;`) */
export const afterElse =
  (end = ""): First =>
  (snippet) =>
    " else " +
    (/^(\{|if\b)/.test(snippet)
      ? snippet
      : `{ ${snippet}${/[;}]$/.test(snippet) ? "" : end} }`);
