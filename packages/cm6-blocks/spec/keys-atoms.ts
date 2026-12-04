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
  shared: boolean
): boolean {
  const atoms = (t: string): string =>
    t
      .split(/[\s()[\]{},:;]+/)
      .filter(Boolean)
      .sort()
      .join("\u0001");
  const lines = (t: string): number => t.split("\n").length;
  // (a move may add or drop blank lines between blocks: the lines with text are the same count)
  const texty = (t: string): number =>
    t.split("\n").filter((l) => l.trim()).length;
  return (
    atoms(a) === atoms(b) &&
    (lines(a) === lines(b) ||
      (shared && lines(b) > lines(a)) ||
      texty(a) === texty(b)) &&
    (shared ? rootsB <= rootsA : rootsB === rootsA)
  );
}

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
      /^[ \t]*([<>]|[\u0080-\uffff])/m.test(before + "\n" + after))
  );
}
