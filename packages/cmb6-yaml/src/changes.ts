/*
 * What YAML adds to a change (`BlockTable.adjustChanges`). A list is written with a `- ` before each item, a mapping as `key: value`, and a
 * value that is a list or a mapping starts on the line below its key: a block that goes from one kind of place to another needs other signs there.
 */
import type { SyntaxNode, Tree } from "@lezer/common";
import type { TextChange } from "@bootstrapworld/cm6-blocks";
import {
  before,
  isEntry,
  isItem,
  isPair,
  needsLine,
  signsOf,
  spaces,
} from "./indentation";
import { yamlParser } from "./parser";

const IN_FLOW = ["FlowSequence", "FlowMapping"];
/** a line that is no part of the values: the start or the end of a document, a directive, a comment */
const isApart = (own: string): boolean =>
  /^(?:#|%|(?:---|\.\.\.)(?:\s|$))/.test(own);
const lineEnd = (text: string, pos: number): number => {
  const at = text.indexOf("\n", pos);
  return at < 0 ? text.length : at;
};
const indentOf = (line: string): number =>
  line.length - line.trimStart().length;

/** the first node around `pos`, on either side of it, that `is` */
function around(
  tree: Tree,
  pos: number,
  is: (n: SyntaxNode) => boolean
): SyntaxNode | undefined {
  for (const side of [1, -1] as const)
    for (
      let n: SyntaxNode | null = tree.resolveInner(pos, side);
      n;
      n = n.parent
    )
      if (is(n)) return n;
  return undefined;
}

/** `lines` further in by `by` */
const shifted = (lines: string[], by: number): string[] =>
  lines.map((l) => {
    if (!l.trim()) return l;
    return by >= 0 ? spaces(by) + l : l.slice(Math.min(-by, indentOf(l)));
  });

/** the parts of `insert` that start at column `col`, each with the lines that belong to it */
function partsOf(insert: string, col: number): string[][] {
  const parts: string[][] = [];
  insert.split("\n").forEach((line, i) => {
    const starts =
      !!line.trim() &&
      (!i || (indentOf(line) === col && !/^\s*[\]}]/.test(line)));
    if (starts || !parts.length) parts.push([line]);
    else parts[parts.length - 1].push(line);
  });
  return parts;
}

/** what is put in a list whose items start at column `col`: a block that is no item becomes one, and pairs together one mapping */
function asItems(insert: string, col: number): string {
  let inMapping = false;
  return partsOf(insert, col)
    .map((lines) => {
      const lead = /^\s*/.exec(lines[0])![0];
      const own = lines[0].slice(lead.length);
      if (!own || isApart(own)) return lines;
      const pair = isPair(own);
      const goesOn = pair && inMapping;
      inMapping = pair;
      if (isItem(own)) return lines;
      const head = lead + (goesOn ? "  " : "- ") + own;
      return [head, ...shifted(lines.slice(1), pair ? 2 : 0)];
    })
    .flat()
    .join("\n");
}

/** a value alone as the key of a pair; one that has lines is written `? value` */
function asKey(lines: string[]): string[] {
  const [, lead, value, comment] = /^(\s*)(.*?)((?:\s+#.*)?)$/.exec(lines[0])!;
  return lines.slice(1).some((l) => l.trim())
    ? [`${lead}? ${lines[0].slice(lead.length)}`, ...lines.slice(1)]
    : [`${lead}${value || "___"}:${comment}`, ...lines.slice(1)];
}

/** what is put in a mapping whose pairs start at column `col`: an item loses its `- `, and a value alone becomes a key */
const asPairs = (insert: string, col: number): string =>
  partsOf(insert, col)
    .map((lines): string => {
      const [, lead, sign, own] = /^(\s*)((?:-(?:[ \t]+|$))?)(.*)$/.exec(
        lines[0]
      )!;
      if (!sign)
        return (
          !own || isApart(own) || isPair(own) ? lines : asKey(lines)
        ).join("\n");
      const rest = lines.slice(1);
      const first = rest.find((l) => l.trim() && !/^\s*#/.test(l));
      if (own && !own.startsWith("#")) {
        // (the other entries of a list or a mapping in the item are below its first; a value stays as it is)
        const by = isEntry(own) ? -sign.length : 0;
        return asPairs([lead + own, ...shifted(rest, by)].join("\n"), col);
      }
      if (!first) return [`${lead}___:${own && " "}${own}`, ...rest].join("\n");
      // (what is in the item starts on the next line)
      const inner = shifted(rest, col - indentOf(first)).join("\n");
      const below = asPairs(inner.trimStart(), col);
      return own ? `${lead}${own}\n${spaces(col)}${below}` : lead + below;
    })
    .join("\n");

/** the lines of a value, further in than the entry at column `col` that it is in (a value that was the whole document has them at column 0) */
function furtherIn(insert: string, col: number): string {
  const lines = insert.split("\n");
  const least = Math.min(
    ...lines
      .slice(1)
      .filter((l) => l.trim())
      .map(indentOf)
  );
  return /^\s*[[{]/.test(insert) || least > col
    ? insert
    : [lines[0], ...shifted(lines.slice(1), 2)].join("\n");
}

/** the blank space before the entry that the start of a line, `line`, is in (`  - ? a`) */
const columnOf = (line: string): string =>
  spaces(signsOf(line).trimEnd().length - 1);

/** what is put after a key or a `-`: `c` and, where the comment at the end of the line has to go before the lines of the value, what takes it out */
function asValue(text: string, c: TextChange): TextChange[] {
  const line = before(text, c.from) + /^[ \t]*/.exec(c.insert)![0];
  // (the value of a `? key`)
  if (/^\n: /.test(c.insert))
    return [{ ...c, insert: c.insert.replace("\n", `\n${columnOf(line)}`) }];
  const own = c.insert.trimStart();
  if (!own.trim() || /^\s*\n/.test(c.insert)) return [c];
  let insert = c.insert;
  if (isEntry(own) && needsLine(line))
    insert = `\n${spaces(signsOf(line).length + 2)}${own}`;
  else if (line.trim() && own.includes("\n") && !isEntry(own))
    insert = furtherIn(
      insert,
      signsOf(line) === line ? line.trimEnd().length - 1 : signsOf(line).length
    );
  // (no space is left at the end of the line)
  const start = text.slice(0, c.from).trimEnd().length;
  const spaceBefore =
    insert.startsWith("\n") && start < c.from
      ? [{ from: start, to: c.from, insert: "" }]
      : [];
  const eol = lineEnd(text, c.to);
  const rest = text.slice(c.to, eol);
  const first = insert.indexOf("\n");
  if (
    first < 0 ||
    !/^[ \t]+#/.test(rest) ||
    !/^\s*$|(^|\s)[|>][-+\d]*$/.test(insert.slice(0, first))
  )
    return [...spaceBefore, { ...c, insert }];
  return [
    ...spaceBefore,
    { ...c, insert: insert.slice(0, first) + rest + insert.slice(first) },
    { from: c.to, to: eol, insert: "" },
  ];
}

/** where the entries of the list or mapping `n` are */
function entriesOf(n: SyntaxNode): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let mark = -1;
  for (let k = n.firstChild; k; k = k.nextSibling)
    if (k.name === "-" || k.name === "?") mark = k.from;
    else if (k.name === "Item" || k.name === "Pair") {
      out.push({ from: mark < 0 ? k.from : mark, to: k.to });
      mark = -1;
    }
  return out;
}

/** the end of what is before `pos`, blank space and comments aside */
function endBefore(text: string, pos: number): number {
  let end = pos;
  for (;;) {
    end = text.slice(0, end).trimEnd().length;
    const comment = /(?:^|\s)#.*$/.exec(before(text, end));
    if (!comment) return end;
    end -= comment[0].length;
  }
}

/** the list or mapping, written with a line for each entry, that `c` puts blocks in; undefined: it writes a value */
function listOf(
  tree: Tree,
  text: string,
  c: TextChange
): { node: SyntaxNode; col: number } | undefined {
  const lead = /^\s*/.exec(c.insert)![0];
  const newLine = lead.lastIndexOf("\n");
  const line = before(text, c.from);
  const col = newLine < 0 ? line.length : lead.length - newLine - 1;
  // (between entries, or in place of one of several)
  const isPlace = (n: SyntaxNode): boolean => {
    if (newLine >= 0 || /\n[ \t]*$/.test(c.insert)) return true;
    const entries = entriesOf(n);
    return (
      c.to > c.from &&
      entries.length > 1 &&
      entries.some((e) => e.from === c.from && e.to <= c.to)
    );
  };
  const isList = (n: SyntaxNode): boolean =>
    (n.name === "BlockSequence" || n.name === "BlockMapping") &&
    before(text, entriesOf(n)[0]?.from ?? n.from).length === col &&
    isPlace(n);
  const node =
    around(tree, c.from, isList) ??
    // (after the last entry, with a comment or the `...` of the document below it)
    around(tree, endBefore(text, c.from), isList);
  return node && { node, col };
}

/** `c`, or what puts the new entry below the comment that ends the line, where it would be written before it */
function belowComment(text: string, c: TextChange): TextChange {
  if (c.from !== c.to) return c;
  const line = before(text, c.from);
  const at = lineEnd(text, c.to);
  if (signsOf(line) === line || !/^[ \t]*#/.test(text.slice(c.to, at)))
    return c;
  if (/^\n(?!: )/.test(c.insert)) return { ...c, from: at, to: at };
  const next = /\n[ \t]*$/.exec(c.insert);
  return next ? { from: at, to: at, insert: next[0] + c.insert.trimEnd() } : c;
}

/** the deletion `c`; a value that is on lines of its own takes them along: its key stays, with nothing below it */
function goneWithLine(tree: Tree, text: string, c: TextChange): TextChange {
  const line = before(text, c.from);
  const end = c.from + text.slice(c.from, c.to).trimEnd().length;
  if (text[c.to - 1] === "\n") return c;
  if (c.insert || end === c.from || line.length === c.from || line.trim())
    return c;
  if (text.slice(c.to, lineEnd(text, c.to)).trim()) return c;
  // (the parser's node of a mapping starts with the blank space before it)
  const isValue = (n: SyntaxNode): boolean =>
    n.to === end &&
    n.from <= c.from &&
    !text.slice(n.from, c.from).trim() &&
    /^(Pair|Item|Tagged|Anchored)$/.test(n.parent?.name ?? "");
  return around(tree, c.from, isValue)
    ? { ...c, from: c.from - line.length - 1 }
    : c;
}

function adjusted(tree: Tree, text: string, given: TextChange): TextChange[] {
  const c = belowComment(text, given);
  if (!c.insert.trim()) return [goneWithLine(tree, text, c)];
  const flow = around(
    tree,
    c.from,
    (n) => IN_FLOW.includes(n.name) && n.from < c.from && n.to > c.from
  );
  if (flow) {
    // (`{a: b: 1}` is no value; the `: ` is written with a value that had none)
    const [, sign, own] = /^(\s*:\s|\s*)(.*)$/s.exec(c.insert)!;
    const isValue =
      sign.includes(":") || /:[ \t]*$/.test(text.slice(0, c.from));
    const bare = own.replace(/(^|, *|\n *)-[ \t]+/g, "$1");
    const insert =
      isValue && isPair(bare.trim())
        ? bare.replace(/\S(?:.*\S)?/s, "{$&}")
        : bare;
    return [{ ...c, insert: sign + insert }];
  }
  const list = listOf(tree, text, c);
  if (!list) return asValue(text, c);
  const write = list.node.name === "BlockSequence" ? asItems : asPairs;
  return [{ ...c, insert: write(c.insert, list.col) }];
}

export function adjustChanges(
  text: string,
  changes: readonly TextChange[]
): TextChange[] {
  if (!text.trim()) return [...changes];
  const tree = yamlParser.parse(text);
  const out: TextChange[] = [];
  changes.forEach((c, i) => {
    const more = adjusted(tree, text, c);
    const prev = out[out.length - 1] as TextChange | undefined;
    const next = changes[i + 1] as TextChange | undefined;
    const fits =
      (!prev || prev.to <= more[0].from) &&
      (!next || more[more.length - 1].to <= next.from);
    out.push(...(fits ? more : [c]));
  });
  return out;
}
