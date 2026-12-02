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
  // (a top-level move may add blank lines between blocks: the lines with text are the same count)
  const texty = (t: string): number =>
    t.split("\n").filter((l) => l.trim()).length;
  return (
    atoms(a) === atoms(b) &&
    (lines(a) === lines(b) ||
      (shared && lines(b) > lines(a)) ||
      (lines(b) > lines(a) && texty(a) === texty(b))) &&
    (shared ? rootsB <= rootsA : rootsB === rootsA)
  );
}
