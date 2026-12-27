// Where the lines of a block of YAML start. The text decides, not the tree: the block may be one that is about to be written.

/** the signs an entry can start with, one after another: `- - ? ` */
const SIGNS = /^[ \t]*(?:[-?:](?=[ \t]|$)[ \t]*)*/;

/** one line that starts an entry of a mapping: a key and its `:` */
const KEY =
  /^(?:[&!][^\s,[\]{}]*[ \t]+)*(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\n]|'')*'|\[[^\]\n]*\]|\{[^}\n]*\}|\*[^\s,[\]{}]+|(?:[^\s\-?:,[\]{}#&*!|>'"%@`]|[-?:](?=\S))(?:[^\n:#]|:(?=\S)|(?<=\S)#)*)?[ \t]*:(?=\s|$)/;

export const isItem = (block: string): boolean => /^-(?=\s|$)/.test(block);
export const isPair = (block: string): boolean =>
  /^\?(?=\s|$)/.test(block) || KEY.test(block);
/** does `block` start with an entry of a list or a mapping (each of which has a line, and all of them the same column)? */
export const isEntry = (block: string): boolean =>
  isItem(block) || isPair(block);

export const spaces = (n: number): string => " ".repeat(Math.max(n, 0));
/** the text of the line of `pos` before it */
export const before = (text: string, pos: number): string =>
  text.slice(text.lastIndexOf("\n", pos - 1) + 1, pos);
/** the part of a line, up to a block in it, that is blank or signs of entries */
export const signsOf = (line: string): string => SIGNS.exec(line)![0];

/** the column of the entry that a value in the lines above `pos` belongs to; the value starts its line, at column `col` */
function columnAbove(text: string, pos: number, col: number): number {
  let end = pos - col - 1;
  while (end > 0) {
    const line = before(text, end);
    if (/^(---|\.\.\.)(\s|$)/.test(line)) break;
    const own = line.length - line.trimStart().length;
    if (line.trim() && !/^\s*#/.test(line) && own < col) {
      const signs = signsOf(line);
      const starts = [...signs.matchAll(/\S/g)].map((m) => m.index);
      if (signs.length < line.length) starts.push(signs.length);
      return Math.max(...starts.filter((c) => c < col));
    }
    end -= line.length + 1;
  }
  return 0;
}

/**
 * `BlockTable.indentation`. The entries of a list or a mapping all start at the column of the first one, which may be after a `- `. The
 * lines of a value (a block scalar, a string that goes on) are further in than the entry it is in, however much: that is kept, and so the column
 * of the entry is what they are measured from.
 */
export function indentation(text: string, pos: number, block: string): string {
  const line = before(text, pos);
  const signs = signsOf(line);
  const startsHere = signs === line;
  // (a mapping with a comment before its first pair)
  if (isEntry(block.replace(/^(?:#.*\s*\n\s*)+/, ""))) {
    if (startsHere) return spaces(line.length);
    // (after a key: it goes to the next line)
    return spaces(signs.length + (needsLine(line) ? 2 : 0));
  }
  if (!line.trim())
    return /^[[{]/.test(block)
      ? line
      : spaces(columnAbove(text, pos, line.length));
  return spaces(startsHere ? line.trimEnd().length - 1 : signs.length);
}

/** is `line` all that is before a value which is after a key (`a: `, `- a: !tag `), so that an entry cannot start there? */
export const needsLine = (line: string): boolean =>
  signsOf(line) !== line && /:[ \t]*(?:[ \t][&!]\S*[ \t]*)*$/.test(line);
