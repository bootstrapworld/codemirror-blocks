import { parser } from "@lezer/rust";
import { punctuationChanges as punctuation } from "@bootstrapworld/cm6-blocks";

/**
 * Rust ends a statement with `;` and a match arm with `,`, except the last one of a block (its value) and what ends with a `}` of its
 * own. A `;` goes also before a line that would otherwise go on the statement before it (`a` + `(b, c)` is a call, `a` + `*b = 1` a product).
 */
export const punctuationChanges = punctuation({
  errors: (text) => {
    let n = 0;
    parser.parse(text).iterate({
      enter: (node) => {
        if (node.type.isError) n++;
      },
    });
    return n;
  },
  skip: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\]|\\[\s\S])*"?|'(?:\\.[^'\n]*|[^'\\\n])'/g,
  signs: [";", ","],
  joins: (before, after) =>
    /[\w)\]"'?]/.test(before) && /^([([]|[*&-](?![\s&=>-]))/.test(after),
});
