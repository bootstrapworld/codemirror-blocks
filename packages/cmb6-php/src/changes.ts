/*
 * What an edit of blocks needs beside the blocks' own text: a `;` after a statement that had none (it was before `?>`), and `<?php` and `?>` where
 * a statement and the text outside PHP come to stand beside each other.
 */
import {
  punctuationChanges,
  type BlockTable,
  type TextChange,
} from "@bootstrapworld/cm6-blocks";
import { parser } from "./parser";
import { isPage } from "./tokens";

const HEREDOC =
  /<<<[ \t]*(["']?)([\w\u00a1-\uffff]+)\1\r?\n(?:[\s\S]*?\n)??[ \t]*\2(?![\w\u00a1-\uffff])/
    .source;
/** comments (a `//` one ends before `?>` as well) and strings. The one group before `\2` is the quote of a heredoc's name */
export const skip = new RegExp(
  [
    HEREDOC,
    /(?:\/\/|#(?!\[))(?:(?!\?>)[^\n])*/.source,
    /\/\*[\s\S]*?(?:\*\/|$)/.source,
    /"(?:[^"\\]|\\[\s\S])*"?/.source,
    /'(?:[^'\\]|\\[\s\S])*'?/.source,
    /`(?:[^`\\]|\\[\s\S])*`?/.source,
  ].join("|"),
  "g"
);
const CLOSE = new RegExp(`${skip.source}|\\?>`, "g");
const OPEN = /<\?(?![xX])/g;

const startsOutside = (text: string): boolean => {
  const open = text.search(/<\?(?![xX])/);
  return open >= 0 && isPage(text.slice(0, open));
};

/** is what comes after the first `end` characters of `text` outside PHP? */
function outsideAt(text: string, end = text.length): boolean {
  let outside = startsOutside(text);
  for (let at = 0; ;) {
    const sign = outside ? OPEN : CLOSE;
    sign.lastIndex = at;
    const m = sign.exec(text);
    // (`<?p|hp`: not yet)
    const to = m ? m.index + m[0].length + (outside ? 1 : 0) : Infinity;
    if (!m || to > end) return outside;
    if (outside || m[0] === "?>") outside = !outside;
    at = m.index + m[0].length;
  }
}

/** the changes, with a `<?php` or `?>` wherever a piece of PHP would be read as text, or text as PHP */
function tagged(text: string, changes: readonly TextChange[]): TextChange[] {
  if (!/<\?/.test(text)) return [...changes];
  return changes.map((c) => {
    const before = outsideAt(text, c.from);
    const after = outsideAt(text, c.to);
    if (!c.insert.trim()) {
      if (before === after || c.to >= text.length) return c;
      const sign = before ? "<?php" : "?>";
      const gap = c.insert || (before ? "\n" : "");
      return { ...c, insert: before ? sign + gap : gap + sign };
    }
    const plain = !/<\?|\?>/.test(c.insert);
    // (a word put into the text stays text; a statement put above it, or below it at the end of the program, has a line of its own)
    const own =
      (c.from === 0 && /\n$/.test(c.insert)) ||
      (c.from === text.length &&
        /\n[ \t]*$/.test(text + /^\s*/.exec(c.insert)![0]));
    if (plain && before && after && !own) return c;
    const starts = startsOutside(c.insert);
    const ends = outsideAt(c.insert);
    let { insert } = c;
    // (a line break before the statement stays before the `<?php`)
    if (before !== starts)
      insert = before
        ? insert.replace(/^\s*/, (gap) => `${gap}<?php\n`)
        : `?>${insert}`;
    if (ends !== after && c.to < text.length)
      insert = ends
        ? insert.replace(/\s*$/, (gap) => `<?php${gap || "\n"}`)
        : insert.replace(/\s*$/, (gap) => `${gap || " "}?>`);
    return { ...c, insert };
  });
}

const punctuated = punctuationChanges({
  errors: (text) => {
    let n = 0;
    parser.parse(text).iterate({
      enter: (node) => {
        if (node.type.isError) n++;
      },
    });
    return n;
  },
  skip,
  signs: [";"],
});

export const adjustChanges: NonNullable<BlockTable["adjustChanges"]> = (
  text,
  changes
) => punctuated(text, tagged(text, changes));

/** what a statement needs after it when another follows: one that stood before `?>` can be without its `;` */
export const terminator = (block: string): string => {
  const said = block
    .replace(skip, (m) => (/^(\/[/*]|#)/.test(m) ? "" : "_"))
    .trim();
  return !said || /([;{}:]|\?>|<\?(php|=)?)$/i.test(said) ? "" : ";";
};
