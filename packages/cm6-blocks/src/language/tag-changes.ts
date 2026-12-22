/*
 * What a language of tags (HTML, XML) adds to a change (`BlockTable.adjustChanges`): a renamed tag takes its closing tag with it, and two
 * texts that a change would bring together keep a space between them (without it, two blocks of words become one block, and two words one word).
 */
import type { Parser, SyntaxNode, Tree } from "@lezer/common";
import type { TextChange } from "../model/types";

const TEXT = /^(Text|EntityReference|CharacterReference|InvalidEntity)$/;
/** is the character at `pos` one of a text between tags (not blank)? */
const isText = (tree: Tree, text: string, pos: number): boolean => {
  if (pos < 0 || pos >= text.length || /\s/.test(text[pos])) return false;
  const n: SyntaxNode = tree.resolveInner(pos, 1);
  // (a reference in an attribute value is no text of the page)
  return TEXT.test(n.name) && n.parent?.name !== "AttributeValue";
};

/** the change of the closing tag's name, when `c` renames the opening one */
function renamed(
  tree: Tree,
  text: string,
  c: TextChange,
  changes: readonly TextChange[],
  sameName: (a: string, b: string) => boolean
): TextChange | null {
  if (text[c.from - 1] !== "<" || c.to === c.from) return null;
  const name = tree.resolveInner(c.from, 1);
  if (
    name.name !== "TagName" ||
    name.from !== c.from ||
    name.to !== c.to ||
    name.parent?.name !== "OpenTag"
  )
    return null;
  const close = name.parent.parent?.getChild("CloseTag")?.getChild("TagName");
  return close &&
    sameName(text.slice(close.from, close.to), text.slice(c.from, c.to)) &&
    !changes.some((o) => o.from < close.to && o.to > close.from)
    ? { from: close.from, to: close.to, insert: c.insert }
    : null;
}

/** the `adjustChanges` of a language that `parser` reads; `sameName`: whether two tag names are the same one (HTML's in any case) */
export const tagChanges =
  (parser: Parser, sameName: (a: string, b: string) => boolean) =>
  (text: string, changes: readonly TextChange[]): TextChange[] => {
    const tree = parser.parse(text);
    // (in the order of the text; a change is never altered, what it needs is a change of its own, so that the editor finds what it wrote)
    const out: TextChange[] = [];
    const sorted = [...changes].sort((a, b) => a.from - b.from || a.to - b.to);
    const space = (at: number): TextChange => ({
      from: at,
      to: at,
      insert: " ",
    });
    sorted.forEach((c, i) => {
      // (what stands next to the change is only known when no other change touches it)
      const alone =
        sorted[i - 1]?.to !== c.from && sorted[i + 1]?.from !== c.to;
      const before = alone && isText(tree, text, c.from - 1);
      const after = alone && isText(tree, text, c.to);
      const words = (ch: string | undefined): boolean =>
        !!ch && !/[\s<]/.test(ch);
      const joins = c.insert === "" && c.to > c.from && before && after;
      if (joins) {
        out.push(c, space(c.to));
      } else {
        if (before && words(c.insert[0])) out.push(space(c.from));
        out.push(c);
        if (after && c.insert && !/[\s>]/.test(c.insert[c.insert.length - 1]))
          out.push(space(c.to));
      }
      const close = renamed(tree, text, c, changes, sameName);
      if (close) out.push(close);
    });
    return out.sort((a, b) => a.from - b.from);
  };
