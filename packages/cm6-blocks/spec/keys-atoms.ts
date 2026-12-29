// The rule of an accepted move shared by both soak runners (see spec/keys-probe.ts); pure, so the browser runner can import it in node.
/**
 * Is `b` the text of `a` after an accepted move: the same words, no line joined or split, and as many top-level blocks? A move across the slots of
 * a node gives the nodes other roles (so their kinds and leaves change): allowed while every word is still there. Top-level blocks that shared a
 * line (`shared`), a statement the parser could not finish (`import json, 1`), go one to a line once moved, and the recovery's empty placeholder
 * for the missing name goes when the line is split.
 */
export function sameAtoms(
  a: string,
  b: string,
  rootsA: number,
  rootsB: number,
  shared: boolean,
  /** text that glues or parts when it is moved (`asiHazard`, a program that does not parse): only the words are held to the move */
  loose = false,
  /** statements of one block shared a line: they may go one to a line (the count of top-level blocks stays as it was) */
  split = false
): boolean {
  const atoms = (t: string): string =>
    t
      .replace(/\/\//g, " // ")
      // (the same for the marks of a block comment, also one that is never closed: `Sha/* abc`. Seeds 50086723, 50089995, 50095345)
      .replace(/\/\*|\*\//g, " $& ")
      // (a comment of HTML can touch the text beside it: `-->x`. Seed 484891)
      .replace(/<!--|-->/g, " $& ")
      // (and so can a closing tag that closes nothing, which a move takes away from its text: `plums</li>`. Seed 50026698)
      // (also one that is not finished, `></span`. Seed 50133894)
      .replace(/<\/[\w:.-]+>?/g, " $& ")
      // (and the start of one that has no name, `li ></`. Seed 50012045)
      .replace(/<\/(?![\w:.-])/g, " $& ")
      .split(/[\s()[\]{},:;#]+/)
      .filter(Boolean)
      .sort()
      .join("\u0001");
  const lines = (t: string): number => t.split("\n").length;
  // (a move may add or drop blank lines between blocks: the lines with text are the same count)
  const texty = (t: string): number =>
    t.split("\n").filter((l) => l.trim()).length;
  if (loose) return atoms(a) === atoms(b);
  return (
    atoms(a) === atoms(b) &&
    (lines(a) === lines(b) ||
      ((shared || split) && lines(b) > lines(a)) ||
      texty(a) === texty(b)) &&
    (shared ? rootsB <= rootsA : rootsB === rootsA)
  );
}

/**
 * `text` as `sameAtoms` is to see it: in YAML a move writes the signs that the new place needs (a `- `, a key for an item that has nothing in it)
 * and leaves out those it does not. In PHP it writes the `<?php` and `?>` that keep code code and the page's text text (seed 50050741).
 */
export const withoutSigns = (language: string, text: string): string =>
  language === "yaml"
    ? text.replace(/(^|\s)(?:[-?]|___)(?=[\s:]|$)/g, "$1")
    : language === "php"
      ? text.replace(/<\?php\b|\?>/g, " ")
      : text;

/**
 * Did a move write `<?php` and `?>` (PHP)? What was one text between two pieces of code can then be two, one of them empty: the count of the
 * top-level blocks is not held to the move. (Seeds 50056299, 50010303)
 */
export const tagsAdded = (
  language: string,
  before: string,
  after: string
): boolean =>
  language === "php" &&
  before.split("<?php").length !== after.split("<?php").length;

/**
 * A selection that a swap across slots leaves on text that is no node: a word at the head of a list (it became a form keyword, a token) or a
 * bracketed group (it took the place of a function's header: `(define (total) fact)` has the name and the parameters, not a call).
 */
export function selectionIsStructuralText(
  text: string,
  from: number,
  to: number
): boolean {
  const sel = text.slice(from, to);
  if (from > 0 && "([".includes(text[from - 1]) && /^[\w-]+$/.test(sel))
    return true;
  if (!/^[([{]/.test(sel) || !/[)\]}]$/.test(sel)) return false;
  let depth = 0;
  for (let i = 0; i < sel.length; i++) {
    if ("([{".includes(sel[i])) depth++;
    else if (")]}".includes(sel[i]) && --depth === 0 && i < sel.length - 1)
      return false;
  }
  return depth === 0;
}

/**
 * JavaScript with no semicolons: a statement that starts a line with `[`, `(` or a backtick goes on the line before (`1` + `[1, 2]` is
 * `1[1, 2]`), so a move that reorders such statements can join or part them. The generator writes such programs; the move is the editor's
 * to refuse, but the soak does not hold the statement count against it.
 */
export function asiHazard(
  language: string,
  before: string,
  after: string
): boolean {
  return (
    (language === "javascript" &&
      /^[ \t]*[[(`]/m.test(before + "\n" + after)) ||
    // (Scheme: the grammar reads a top-level `<` or `>` and the block on the next line as one call, `<\n(e)`, which `+` or `x` are not. Seed 16110800;
    // the grammar is the package `cm6-lezer-scheme-common-lang`'s)
    // (and a non-ASCII word, `你`, which the grammar reads as the head of the call that the block on the next line makes. Seed 17200306)
    (language === "scheme" &&
      /^[ \t]*([<>=*]|[\u0080-\uffff])/m.test(before + "\n" + after)) ||
    // (Scheme and WeScheme: a `#` on its own is the start of a vector, a datum comment `#;` comments out the next block, and a `|` opens a
    // symbol that holds what follows it: a block moved next to one is read with it. Seeds 164440, 399474, 251067. The generator writes such
    // text from the characters of the languages' tokens)
    ((language === "scheme" || language === "wescheme") &&
      /(^|[\s()[\]])#(\s|;|\||$)|\|/m.test(before + "\n" + after)) ||
    // (JavaScript: a line that starts with `/` is a regular expression, or the start of one: what follows it on the line is inside it. Seed 223956)
    (language === "javascript" &&
      /^[ \t]*\/[^/*]/m.test(before + "\n" + after)) ||
    // (Scheme: `#define` is the `#d` number prefix and then a word, a lone `'` quotes what follows on another line, `...` and `..` are words
    // the reader takes as they come, a comment can sit right after a bracket. Seeds 303368, 214527, 479541, 532586, 353548)
    ((language === "scheme" || language === "wescheme") &&
      /(^|[\s()[\]])#[a-zA-Z]{2,}|'\s|\.\.|\(\s*;/m.test(before)) ||
    // (Python: a comment that starts right after code, `Tr#c`, gets a space before it when its line moves. Seed 157432)
    (language === "python" && /\S#/.test(before)) ||
    // (WebAssembly text: what belongs to an instruction with no parentheses is what comes after its name, so `i32.const 1` with its parts
    // swapped, `1 i32.const`, is two things. Seed 43100055)
    (language === "wast" && /(^|\s)[a-z][\w.]*\s+[^\s();a-z]/m.test(before)) ||
    // (Python and JavaScript: a quote that is never closed on its line swallows what follows it, `x = 'aelse:` takes the next line's words; a
    // move that changes what the quote reaches changes the text's words. Seed 102427)
    ((language === "python" || language === "javascript") &&
      (/^[^'"`\n]*(['"`])[^'"`\n]*$/m.test(before) ||
        // (and a template literal or a string that runs over lines, with an odd number of one quote: the same reach. Seeds 68858, 267164)
        ["'", '"', "`"].some((q) => before.split(q).length % 2 === 0)))
  );
}
