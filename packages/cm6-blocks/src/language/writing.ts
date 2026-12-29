/*
 * Writing: the text changes that put blocks into a list, take them out of it, and write a template. Each is a change of the text the blocks
 * were parsed from; nothing here changes a block.
 */
import type { Tree } from "@lezer/common";
import type { BNode, ReadonlySlot, Slot, TextChange } from "../model/types";
import { DEFAULT_BLANK, type BlockTable, type Syntax } from "./lezer";

/** `texts` written one after another as items of `slot` */
export function joinItems(
  table: BlockTable,
  text: string,
  slot: Slot,
  texts: string[]
): string {
  const sep = separatorFor(table, text, slot);
  return texts
    .map((x, i) =>
      i + 1 < texts.length ? x + terminatorOf(table, slot, x) : x
    )
    .join(sep);
}
export function terminatorOf(
  table: BlockTable,
  slot: Slot,
  block: string
): string {
  return table.statementSlots?.includes(slot.name)
    ? (table.terminator?.(block) ?? "")
    : "";
}

/** what the table says is between two blocks of `slot` */
function tableSeparator(table: BlockTable, text: string, slot: Slot): string {
  // (only what the table has itself: every object has a `constructor`, and so is a slot of Pyret's `[list: 1]` called. Soak seed 45000933)
  const { separators = {} } = table;
  const named = [slot.name, slot.owner.kind].find((k) =>
    Object.hasOwn(separators, k)
  );
  return (
    table.separatorFor?.(slot, text) ??
    rowOf(slot, table)?.sep ??
    (named === undefined ? " " : separators[named])
  );
}
/** are there commas between the blocks of `slot`? */
const hasCommas = (table: BlockTable, text: string, slot: Slot): boolean =>
  tableSeparator(table, text, slot).includes(",");

/**
 * Is there a sign in `sep` that is between blocks only: a comma, the `<<` of C++, the `|` of a type? A comment beside a block needs none. (Not a
 * `;`, which ends a statement.)
 */
export const hasSign = (sep: string): boolean => /[^\s;]/.test(sep);

/** what is written between two blocks of `slot`: what the table says, and a line break where the list has one at each */
export function separatorFor(
  table: BlockTable,
  text: string,
  slot: Slot
): string {
  const sep = tableSeparator(table, text, slot);
  // (statements have a line each: the table says how)
  if (sep.includes("\n") && !sep.includes(",")) return sep;
  return lineBreakIn(text, slot, sep) ?? sep;
}

/**
 * The separator `sep` of a list that is written one block to a line (the first may be right after the bracket), with the list's own line break
 * and indentation, so that a block that is moved or put there has a line of its own too. Undefined: two of its blocks share a line.
 */
function lineBreakIn(
  text: string,
  slot: Slot,
  sep: string
): string | undefined {
  // (`slot` may be the list without the blocks that move: how it is written is for all of them to say)
  const list = slot.owner.slots.find((s) => s.name === slot.name) ?? slot;
  const blocks = list.nodes.filter((n) => n.kind !== "comment");
  const gaps = blocks
    .slice(1)
    .map((n, i) => text.slice(blocks[i].to, Math.max(n.from, blocks[i].to)));
  if (!gaps.length || !gaps.every((g) => g.includes("\n"))) return undefined;
  // (as it is written there: a comma that starts the line, a `\\` that ends it)
  const plain = gaps.find(
    (g) =>
      g.split("\n").length === 2 && g.replace(/\\\n|\s/g, "") === sep.trim()
  );
  if (plain !== undefined) return plain.replace(/[ \t]+\n/, "\n");
  if (gaps.some((g) => g.includes("\\\n"))) return undefined;
  // (with comments or blank lines in all the gaps)
  const at = text.lastIndexOf("\n", blocks[blocks.length - 1].from - 1) + 1;
  const newLine = "\n" + /^[ \t]*/.exec(text.slice(at))![0];
  // (the sign starts the line, `// c` and `<< b` below it, or ends it)
  const sign = sep.trim();
  return sign && gaps.every((g) => g.lastIndexOf(sign) > g.lastIndexOf("\n"))
    ? newLine + sep.trimStart()
    : sep.trimEnd() + newLine;
}

/** `insertChange` for comments, in a list with signs: a comma is between blocks, so they need none, only the end of a line comment's line */
function insertComments(
  table: BlockTable,
  text: string,
  { nodes }: Slot,
  index: number,
  comments: string
): TextChange {
  const next = nodes[index] as BNode | undefined;
  const last = nodes[nodes.length - 1];
  const at = next ? next.from : last.to;
  const ref = text.slice(text.lastIndexOf("\n", (next ?? last).from - 1) + 1);
  const newLine = "\n" + /^[ \t]*/.exec(ref)![0];
  const endsLine = lastComment(table, comments) === "line";
  if (next)
    return { from: at, to: at, insert: comments + (endsLine ? newLine : " ") };
  const afterLine =
    lastComment(table, text.slice(last.from, last.to)) === "line";
  const rest = text.slice(at).split("\n")[0];
  return {
    from: at,
    to: at,
    insert:
      (afterLine ? newLine : " ") +
      comments +
      (endsLine && rest.trim() ? newLine : ""),
  };
}

/** where the comments end that are after the block `ns[i]` on its line, and so go with it: the index of the last, or `i` */
function withItsComments(ns: BNode[], i: number, text: string): number {
  if (!ns[i] || ns[i].kind === "comment") return i;
  let last = i;
  while (
    ns[last + 1]?.kind === "comment" &&
    /^[ \t,;]*$/.test(text.slice(ns[last].to, ns[last + 1].from)) &&
    text[ns[last].to - 1] !== "\n"
  )
    last++;
  return last;
}

/** `insertChange` at the end of a list whose last block `ns[at]` has comments after it on its line, up to `ns[tail]`: it comes after them */
function insertAfterComments(
  table: BlockTable,
  text: string,
  { nodes: ns }: Slot,
  at: number,
  tail: number,
  snippet: string,
  sep: string
): TextChange {
  const block = ns[at];
  const end = ns[tail].to;
  const line = text.slice(text.lastIndexOf("\n", block.from - 1) + 1);
  const toLineEnd = isLineComment(table, text.slice(ns[tail].from, end));
  const newLine = "\n" + /^[ \t]*/.exec(line)![0];
  const between = text.slice(block.to, end);
  if (!hasSign(sep)) {
    const lead = toLineEnd && !sep.includes("\n") ? newLine : sep;
    return { from: end, to: end, insert: lead + snippet };
  }
  const lead = toLineEnd || sep.includes("\n") ? newLine : " ";
  // (the list ends in a comma, and does so after this too)
  if (/^\s*,/.test(between))
    return { from: end, to: end, insert: lead + snippet + "," };
  if (!toLineEnd) return { from: end, to: end, insert: sep + snippet };
  if (sep.startsWith("\n"))
    return { from: end, to: end, insert: sep + snippet };
  // (a comma after the comment would be a part of it)
  return sep.trim() === ","
    ? { from: block.to, to: end, insert: "," + between + lead + snippet }
    : { from: end, to: end, insert: lead + sep.trimStart() + snippet };
}

/** `insertChange` at the end of the list */
function insertLast(
  table: BlockTable,
  text: string,
  slot: Slot,
  snippet: string,
  sep: string
): TextChange {
  const ns = slot.nodes;
  // after the last block that is not a comment (text after a line comment would be part of it)
  let last = ns.length - 1;
  while (last > 0 && ns[last].kind === "comment") last--;
  if (ns[last].kind === "comment")
    return { from: ns[last].to, to: ns[last].to, insert: "\n" + snippet };
  const tail = withItsComments(ns, last, text);
  if (tail > last)
    return insertAfterComments(table, text, slot, last, tail, snippet, sep);
  // the last block already ends with its newline (a Python statement): no second one
  const end = ns[last].to;
  return {
    from: end,
    to: end,
    insert:
      (sep.startsWith("\n") && text[end - 1] === "\n" ? sep.slice(1) : sep) +
      snippet,
  };
}

/** The text change that inserts `snippet` at `index` of a non-empty list slot (positions of the text it was parsed from). */
export function insertChange(
  table: BlockTable,
  text: string,
  slot: Slot,
  index: number,
  snippet: string
): TextChange {
  const sep = separatorFor(table, text, slot);
  const ns = slot.nodes;
  if (!ns.length)
    throw new Error(
      "insert into an empty list: where it goes needs a rule per language"
    );
  if (slot.tight) {
    const change = tightInsert(text, slot, index, snippet, sep);
    if (change) return change;
  }
  if (hasSign(sep) && snippet.trim() && onlyComments(table, snippet))
    return insertComments(table, text, slot, index, snippet);
  // (between a block and the comment after it on its line: the comment stays that block's)
  if (index < ns.length) {
    let before = index - 1;
    while (ns[before]?.kind === "comment") before--;
    const tail = withItsComments(ns, before, text);
    if (tail >= index) index = tail + 1;
  }
  if (index >= ns.length) return insertLast(table, text, slot, snippet, sep);
  // (between a block and a comment that is before its comma, `b /* c */, d`, or at the end of the list: the comma is that of the new block then)
  const block =
    ns[index].kind === "comment" && hasSign(sep)
      ? ns
          .slice(0, index)
          .reverse()
          .find((n) => n.kind !== "comment")
      : undefined;
  if (block && onlyComments(table, text.slice(block.to, ns[index].from)))
    return { from: block.to, to: block.to, insert: sep + snippet };
  // (a line comment that starts its line at another indentation than the block it goes with: Python reads the new block at the comment's
  // column, and a comment at column 0 inside an indented block ends the block. The new block takes the indentation of a block of the list. Seed 114570)
  const at = ns[index].from;
  const lineStart = text.lastIndexOf("\n", at - 1) + 1;
  const own = text.slice(lineStart, at);
  if (ns[index].kind === "comment" && sep.includes("\n") && !own.trim()) {
    const other = ns.find((n) => n.kind !== "comment" && n.from >= at);
    if (other) {
      const ls = text.lastIndexOf("\n", other.from - 1) + 1;
      const want = text.slice(ls, other.from);
      if (!want.trim() && want.length > own.length && want.startsWith(own))
        return {
          from: at,
          to: at,
          insert: want.slice(own.length) + snippet + sep,
        };
    }
  }
  // (a snippet that ends in a line comment, put before another block on a separator with no line break: the block would be part of the comment.
  // Soak seed 332161: a comment moved up past a list item became `# comment, 'walk'`)
  if (endsInLineComment(table, snippet) && !sep.includes("\n"))
    return {
      from: at,
      to: at,
      insert: snippet + "\n" + (own.trim() ? "" : own),
    };
  const alone = hasSign(sep) && needsNoComma(table, slot);
  return { from: at, to: at, insert: snippet + (alone ? " " : sep) };
}

/**
 * Are there only comments in the list, so that a block written before them has nothing to separate? (Where a list may end in a comma it gets one
 * all the same, but not a list with a sign: it has no brackets, and cannot end in a comma.)
 */
const needsNoComma = (table: BlockTable, slot: Slot): boolean =>
  (!table.trailingComma || !!slot.glue) &&
  slot.nodes.every((n) => n.kind === "comment");

/** is `node` the sign of `slot` that needs no separator beside it? */
function isTight(text: string, slot: Slot, node: BNode): boolean {
  return text.slice(node.from, node.to) === slot.tight;
}

/** `insertChange` next to such a sign; undefined: the list's ordinary rule writes it right */
function tightInsert(
  text: string,
  slot: Slot,
  index: number,
  snippet: string,
  sep: string
): TextChange | undefined {
  const ns = slot.nodes;
  const prev = ns[Math.min(index, ns.length) - 1];
  const next = ns[index];
  if (prev?.kind === "comment" || next?.kind === "comment") return undefined;
  const lead =
    !!prev && !isTight(text, slot, prev) && !snippet.startsWith(slot.tight!);
  const trail =
    !!next && !isTight(text, slot, next) && !snippet.endsWith(slot.tight!);
  if (lead && trail) return undefined; // (between two items: their separator is there already)
  if (next && trail)
    return { from: next.from, to: next.from, insert: snippet + sep };
  // (after the block before, so that a comma that is written there stays between the two)
  const at = prev ? prev.to : next.from;
  return { from: at, to: at, insert: (lead ? sep : "") + snippet };
}

/** the signs of a block comment of level `n`: Lua's `--[[` and `]]` are `--[==[` and `]==]` at level 2 (`commentLevel`) */
const signsOfLevel = (
  [open, close]: [string, string],
  sign: string,
  n: number
): [string, string] => [
  open.slice(0, -1) + sign.repeat(n) + open.slice(-1),
  close.slice(0, 1) + sign.repeat(n) + close.slice(1),
];

/** what opens and closes the block comment that starts at `at` in `source`; undefined when none does */
export function blockSigns(
  syntax: Syntax | undefined,
  source: string,
  at = 0
): [string, string] | undefined {
  const { blockComment, commentLevel } = syntax ?? {};
  if (!blockComment) return undefined;
  if (source.startsWith(blockComment[0], at)) return blockComment;
  if (!commentLevel) return undefined;
  const levels = at + blockComment[0].length - 1;
  let n = 0;
  while (source.startsWith(commentLevel, levels + n)) n++;
  const signs = signsOfLevel(blockComment, commentLevel, n);
  return source.startsWith(signs[0], at) ? signs : undefined;
}

/**
 * The block comment `signs` with other words in it. They may not close it early: its level is raised, or, in a language without levels, the
 * signs in the words are left out. `isComment`: is a text one comment and nothing else (where comments nest, an opening sign counts too)?
 * `around`: what is between the signs and the words.
 */
export function blockCommentOf(
  syntax: Syntax | undefined,
  signs: [string, string],
  words: string,
  isComment: (source: string) => boolean,
  [before, after]: [string, string] = [" ", " "]
): string {
  const { blockComment, commentLevel } = syntax ?? {};
  const write = ([open, close]: [string, string], w: string): string =>
    open + before + w + after + close;
  let [open, close] = signs;
  if (blockComment && commentLevel) {
    while (words.includes(close))
      [open, close] = signsOfLevel(
        blockComment,
        commentLevel,
        open.length - blockComment[0].length + 1
      );
    return write([open, close], words);
  }
  if (!words.includes(open) && !words.includes(close))
    return write(signs, words);
  let w = words;
  for (const sign of [close, open]) {
    if (isComment(write(signs, w))) break;
    while (w.includes(sign)) w = w.replace(sign, "");
  }
  return write(signs, w);
}

/** is `source` a comment (or a directive) that goes on to the end of its line? */
export function isLineComment(table: BlockTable, source: string): boolean {
  const { lineComment, directive, otherLineComment, syntax } = table;
  return (
    ([lineComment, directive].some((sign) => sign && source.startsWith(sign)) ||
      (!!otherLineComment && source.search(otherLineComment) === 0)) &&
    !blockSigns(syntax, source)
  );
}

/** what kind of comment `gap` ends in, when it holds nothing but comments and blanks (`"none"`: only blanks); undefined when it holds more */
function lastComment(
  table: BlockTable,
  gap: string
): "line" | "block" | "none" | undefined {
  let rest = gap.trim();
  let last: "line" | "block" | "none" = "none";
  while (rest) {
    const signs = blockSigns(table.syntax, rest);
    if (!signs && !isLineComment(table, rest)) return undefined;
    last = signs ? "block" : "line";
    // (one that is never closed goes on to the end)
    const close = signs ? rest.indexOf(signs[1], signs[0].length) : -1;
    const end = !signs
      ? (rest + "\n").indexOf("\n")
      : close < 0
        ? rest.length
        : close + signs[1].length;
    rest = rest.slice(end).trim();
  }
  return last;
}

/** is there nothing but comments and blanks in `gap`, which ends where a block starts? */
const onlyComments = (table: BlockTable, gap: string): boolean =>
  lastComment(table, gap) !== undefined;

/** is the last line of `snippet` a line comment of the table's language, alone on its line (a block with a comment after it is dealt with elsewhere: the comment goes above it)? */
const endsInLineComment = (table: BlockTable, snippet: string): boolean =>
  isLineComment(table, snippet.slice(snippet.lastIndexOf("\n") + 1).trim());

/**
 * The text changes that remove top-level blocks (roots), as the old editor does (its `DeleteRootEdit` and `removeWhitespace`):
 * only the block's text goes and its line stays, blank, where it was: separators are not joined, blank lines are not
 * collapsed, a Python statement's own newline stays so that the lines after it do not move. The one exception is the
 * old editor's whitespace rule, applied within the line and block by block in document order: a space before the block is
 * taken too when a space or the end of the line follows it, and a space after it when it is first on its line.
 * A comment right before a block that goes as well (cut takes the comment with the block) goes in one piece with it.
 */
function rootRemovals(roots: BNode[], text: string): Map<BNode, TextChange> {
  const sorted = [...roots].sort((a, b) => a.from - b.from || a.to - b.to);
  const out = new Map<BNode, TextChange>();
  const gone: [number, number][] = []; // what earlier blocks took, in the text's own positions
  const isGone = (i: number): boolean => gone.some(([a, b]) => i >= a && i < b);
  const before = (pos: number): string => {
    let i = pos - 1;
    while (i >= 0 && isGone(i)) i--;
    return i < 0 || text[i] === "\n" || text[i] === "\r" ? "" : text[i];
  };
  const after = (pos: number): string => {
    let i = pos;
    while (i < text.length && isGone(i)) i++;
    return i >= text.length || text[i] === "\n" || text[i] === "\r"
      ? ""
      : text[i];
  };
  let chain: number | null = null; // where a run of pieces that go together began (a block, the comment after it, the block after that)
  for (let k = 0; k < sorted.length; k++) {
    const n = sorted[k];
    let from = n.from;
    let to = n.to;
    while (to > from && (text[to - 1] === "\n" || text[to - 1] === "\r")) to--;
    // (a comment that goes with the next block: one piece, the line break between them goes too)
    const nx = sorted[k + 1];
    if (
      nx &&
      (n.kind === "comment" || nx.kind === "comment") &&
      !/\S/.test(text.slice(n.to, nx.from))
    ) {
      out.set(n, { from, to: from, insert: "" });
      gone.push([from, from]);
      chain ??= from;
      continue;
    }
    const prev = sorted[k - 1];
    if (
      prev &&
      (prev.kind === "comment" || n.kind === "comment") &&
      !/\S/.test(text.slice(prev.to, n.from))
    )
      from = prev.from;
    if (chain !== null) {
      from = Math.min(from, chain);
      chain = null;
    }
    const p = before(from);
    const q = after(to);
    if (p === " " && (q === " " || q === "")) {
      let i = from - 1;
      while (i >= 0 && isGone(i)) i--;
      from = i;
    } else if (q === " " && p === "") {
      let i = to;
      while (i < text.length && isGone(i)) i++;
      to = i + 1;
    }
    out.set(n, { from, to, insert: "" });
    gone.push([from, to]);
  }
  return out;
}

/** neighbours in one list that go together, as one change */
interface Run {
  slot: Slot;
  first: BNode;
  last: BNode;
  /** the blocks of the list before and after them */
  prev?: BNode;
  next?: BNode;
  /** the last block before them that stays (no comment) */
  kept?: BNode;
  /** the owner's blocks in its other slots */
  others: BNode[];
  /** what may lie between two blocks of the list */
  between: Between;
  /** (comments only) the comma after them, when it is that of a block before them which stays: `b /* c *\/, d` */
  comma?: number;
}

/**
 * Only blanks and commas may lie between two blocks that go together or between a block and its separator, or blanks and the list's own sign
 * (`sep`): anything else (a bracket the grammar does not make a block of, a stray token) is not ours to take.
 */
interface Between {
  only: RegExp;
  /** the first thing that is something else, and the last (with what may lie there after it) */
  first: RegExp;
  last: RegExp;
}
const between = (sign: string): Between => {
  const may = "\\s" + sign.replace(/[\]\\^-]/g, "\\$&");
  return {
    only: new RegExp(`^[${may}]*$`),
    first: new RegExp(`[^${may}]`),
    last: new RegExp(`[^${may}][${may}]*$`),
  };
};
const COMMAS = between(",");

const separatorOnly = (
  text: string,
  from: number,
  to: number,
  { only }: Between = COMMAS
): boolean => only.test(text.slice(from, to));

/** does something of the list stay after its node `i`, a block or a bracket that is none? */
function staysAfter(
  i: number,
  ns: readonly BNode[],
  go: Set<BNode>,
  text: string
): boolean {
  for (; i + 1 < ns.length; i++) {
    const n = ns[i + 1];
    if (n.kind !== "comment" && !go.has(n)) return true;
    if (!separatorOnly(text, ns[i].to, n.from)) return true;
  }
  return false;
}

/** the blocks of `slot` that are in `go`, in runs */
function runsOf(
  slot: Slot,
  go: Set<BNode>,
  text: string,
  table: BlockTable
): Run[] {
  const row = rowOf(slot, table);
  const sign = row?.sep?.trim();
  const may =
    sign || row?.alsoBetween
      ? between((sign || ",") + (row?.alsoBetween ?? ""))
      : COMMAS;
  const ns = slot.nodes;
  const others = slot.owner.slots
    .filter((q) => q !== slot)
    .flatMap((q) => q.nodes);
  const commas = hasCommas(table, text, slot);
  const runs: Run[] = [];
  let before: BNode | undefined; // (the last block that is no comment, and the last of those that stay)
  let kept: BNode | undefined;
  for (let i = 0; i < ns.length; i++) {
    if (!go.has(ns[i])) {
      if (ns[i].kind !== "comment") kept = before = ns[i];
      continue;
    }
    let j = i;
    /** the comma after node `j`, when there are only comments between it and a block that stays */
    const commaKept = (): number => {
      if (!commas || !before || before !== kept || !ns[j + 1]) return -1;
      if (ns[j].kind !== "comment") return -1;
      const comma = /^\s*,/.exec(text.slice(ns[j].to, ns[j + 1].from));
      return comma ? ns[j].to + comma[0].length - 1 : -1;
    };
    for (; ; j++) {
      if (ns[j].kind !== "comment") before = ns[j];
      if (!ns[j + 1] || !go.has(ns[j + 1])) break;
      if (!separatorOnly(text, ns[j].to, ns[j + 1].from, may)) break;
      if (commaKept() >= 0 && staysAfter(j, ns, go, text)) break;
    }
    const comma = commaKept();
    runs.push({
      slot,
      first: ns[i],
      last: ns[j],
      prev: ns[i - 1],
      next: ns[j + 1],
      kept,
      others,
      between: may,
      comma: comma < 0 ? undefined : comma,
    });
    i = j;
  }
  return runs;
}

/**
 * A list with a sign that needs no separator: what is left of the gap is a comma between two items, nothing beside the sign. Undefined: there
 * is more than a separator around the run, and the ordinary rules apply.
 */
function removeBesideSign(run: Run, text: string): TextChange | undefined {
  const { slot, first, last, prev, next } = run;
  if (!prev && !next) return undefined;
  if (prev?.kind === "comment" || next?.kind === "comment") return undefined;
  const from = prev ? prev.to : first.from;
  const to = next ? next.from : last.to;
  if (
    !separatorOnly(text, from, first.from) ||
    !separatorOnly(text, last.to, to)
  )
    return undefined;
  const comma =
    prev && next && !isTight(text, slot, prev) && !isTight(text, slot, next);
  return { from, to, insert: comma ? ", " : "" };
}

/** with [from, to) gone, would what is before it run into what is after it (a comment right after a block: `7; c`)? */
function wouldTouch(text: string, from: number, to: number): boolean {
  if (from === 0 || to >= text.length) return false;
  return !/[\s([{,;]/.test(text[from - 1]) && !/[\s)\]}]/.test(text[to]);
}

/** comments at the end of the line of a block that stays: the line break after them stays too. Undefined: the run is something else */
function clearLineEnd(run: Run, text: string): TextChange | undefined {
  const { slot, first, last, prev, next } = run;
  const ns = slot.nodes;
  const all = ns.slice(ns.indexOf(first), ns.indexOf(last) + 1);
  if (
    !prev ||
    !next ||
    all.some((n) => n.kind !== "comment") ||
    text.slice(prev.to - 1, first.from).includes("\n") ||
    !/^[ \t]*\r?\n/.test(text.slice(last.to))
  )
    return undefined;
  return { from: blanksBefore(text, first.from), to: last.to, insert: "" };
}

/** a run with a block after it: up to that block, but not over another block of the owner (a comment before the operator) or a stray token */
function removeUpTo(next: BNode, run: Run, text: string): TextChange {
  const { first, last, others } = run;
  // (a text that does not parse can list recovered blocks out of order: the next one may start before this one ends)
  let to = Math.max(last.to, next.from);
  for (const o of others) if (o.from >= last.to && o.from < to) to = o.from;
  const stray = text.slice(last.to, to).search(run.between.first);
  if (stray >= 0) to = last.to + stray;
  const { from } = first;
  return { from, to, insert: wouldTouch(text, from, to) ? " " : "" };
}

/** comments before the comma of a block that stays: with the blank space before them, but for the end of a line that is a comment too */
function removeBeforeComma(
  comma: number,
  { first, last, prev }: Run,
  text: string,
  table: BlockTable
): TextChange {
  const afterLine =
    prev?.kind === "comment" &&
    isLineComment(table, text.slice(prev.from, prev.to)) &&
    !text.slice(last.to, comma).includes("\n");
  const from = afterLine
    ? first.from
    : text.slice(0, first.from).trimEnd().length;
  return { from, to: last.to, insert: "" };
}

/** a run at the end of its list: from the end of the block before it, or of another block of the owner or a stray token between them */
function removeAfter(
  prev: BNode,
  run: Run,
  text: string,
  table: BlockTable
): TextChange {
  const { first, last, others, kept } = run;
  // (a compound statement owns its line break: it goes with its whole lines, or the line before would run into the next one)
  if (last.to > first.from && text[last.to - 1] === "\n") {
    const line = blanksBefore(text, first.from);
    if (line === 0 || text[line - 1] === "\n")
      return { from: line, to: last.to, insert: "" };
  }
  let from = prev.to;
  for (const o of others) if (o.to <= first.from && o.to > from) from = o.to;
  const stray = text.slice(from, first.from).search(run.between.last);
  if (stray >= 0) from += stray + 1;
  // (a node that is not after the one before it in the list: a recovered error block of no width, a comment found inside a neighbour)
  from = Math.min(from, first.from);
  if (prev.kind === "comment" && from === prev.to) {
    // (a list that ended in a comma ends in the one before the comment now, or in none when no block stays)
    const own = kept && commaOf(kept, run.slot, text, table);
    const comma =
      hasCommas(table, text, run.slot) && (!kept || (own && own.at < from))
        ? /^\s*,/.exec(text.slice(last.to))
        : null;
    const to = last.to + (comma ? comma[0].length : 0);
    // (a line comment goes on to the end of its line: what comes after the run stays on a line below it)
    const gap = text.slice(from, first.from);
    if (
      isLineComment(table, text.slice(prev.from, prev.to)) &&
      /^[ \t]*[^\s]/.test(text.slice(to))
    )
      from += gap.includes(",") ? gap.indexOf(",") : gap.length;
    if (from > prev.to || comma) return { from, to, insert: "" };
  }
  // (the block before ends with its own newline (a statement): the run takes its newline too)
  const ownLine =
    text[last.to] === "\n" && (from === 0 || text[from - 1] === "\n");
  return { from, to: last.to + (ownLine ? 1 : 0), insert: "" };
}

/**
 * The comma of `block`, where the list is written with commas: right after it, or after the comments that follow it (`past`). (One that is a
 * block of another list is not the list's: a text that does not parse.)
 */
export function commaOf(
  block: BNode,
  slot: Slot,
  text: string,
  table: BlockTable
): { at: number; past: BNode[] } | null {
  if (!hasCommas(table, text, slot)) return null;
  const ns = slot.nodes;
  const start = ns.indexOf(block);
  for (let i = start; ; i++) {
    const next = ns[i + 1] as BNode | undefined;
    let at = ns[i].to;
    while (/\s/.test(text.charAt(at))) at++;
    if (text[at] === "," && (!next || at < next.from))
      return slot.owner.slots.some(
        (q) => q !== slot && q.nodes.some((n) => n.from <= at && at < n.to)
      )
        ? null
        : { at, past: ns.slice(start + 1, i + 1) };
    if (next?.kind !== "comment" || at !== next.from) return null;
  }
}

/**
 * The commas that have nothing to separate any more. The changes of the runs do not take them (`taken`), since they do not reach over a comment
 * that stays: that of a block that goes, when it is after a comment (the `b` of `f(b /* c *\/, d)`), and one at the end. When all the blocks
 * after a block that stays go, its comma is the last: it stays if the list ended in one (which goes then), and goes if not (`f(a, # c` and a
 * line with `b`).
 */
function commasLeft(
  slot: Slot,
  go: Set<BNode>,
  text: string,
  table: BlockTable,
  taken: (at: number) => boolean
): number[] {
  const ns = slot.nodes;
  const items = ns.filter((n) => n.kind !== "comment");
  const own = items.map((n) => commaOf(n, slot, text, table));
  const end = own.pop();
  const left = own.filter(
    (c, i) => go.has(items[i]) && c?.past.some((n) => !go.has(n))
  );
  let kept = items.length - 1;
  while (kept >= 0 && go.has(items[kept])) kept--;
  if (kept < 0) {
    if (ns.some((n) => !go.has(n))) left.push(end ?? null);
  } else if (kept < own.length) {
    const last = own[kept];
    if (end) left.push(last && !taken(last.at) ? end : null);
    else if (
      !table.trailingComma &&
      !staysAfter(ns.indexOf(items[kept]), ns, go, text)
    )
      left.push(last);
  }
  return left.flatMap((c) => (c && !taken(c.at) ? [c.at] : []));
}

/** where the spaces and tabs before `pos` begin */
function blanksBefore(text: string, pos: number): number {
  while (pos > 0 && (text[pos - 1] === " " || text[pos - 1] === "\t")) pos--;
  return pos;
}

/** all there is between the brackets around [from, to) (`f(\n    x\n)`), or null when something else is there, or no brackets */
function betweenBrackets(
  text: string,
  from: number,
  to: number,
  signs = ""
): { from: number; to: number } | null {
  while (from > 0 && /\s/.test(text[from - 1])) from--;
  while (
    to < text.length &&
    (/[\s,]/.test(text[to]) || signs.includes(text[to]))
  )
    to++;
  return from > 0 && "([{".includes(text[from - 1]) && ")]}".includes(text[to])
    ? { from, to }
    : null;
}

/** a run that is its whole list: with the sign or the blanks before it, or all there is between its brackets (`f()`) */
function removeWholeList(
  run: Run,
  text: string,
  table: BlockTable
): TextChange[] {
  const { slot, first, last } = run;
  const row = rowOf(slot, table);
  const inner = slot.glue
    ? null
    : betweenBrackets(text, first.from, last.to, row?.alsoBetween);
  if (inner) return [{ ...inner, insert: "" }];
  // (a part that is written with a sign of its own, `final=False`, `a: int`, `-> int`, `else`: the sign goes with it)
  const glue = row?.keepSign ? undefined : slot.glue;
  const sign = glue ? signBefore(text, first.from, glue) : -1;
  const to = endOfSign(text, last.to, row?.after);
  if (sign >= 0) return [{ from: sign, to, insert: "" }];
  // (a sign after it, and none before: it was the first thing there, `'a: loop {}`)
  if (to > last.to && !glue)
    return [
      {
        from: first.from,
        to: to + /^\s*/.exec(text.slice(to))![0].length,
        insert: "",
      },
    ];
  const far = glue && signBeforeComment(run, text, table, glue);
  let { from } = first;
  // (lines of its own go whole: the decorators of a Python `def`)
  if (text[last.to - 1] === "\n") {
    const line = blanksBefore(text, from);
    if (line === 0 || text[line - 1] === "\n")
      return [{ from: line, to: last.to, insert: "" }];
  }
  // the blanks before it on the same line (`(h 4)` -> `(h)`), only where what follows closes or ends it: not in `t=>ue`, where the blank
  // is the one before the `=`
  const blanks = blanksBefore(text, from);
  if (
    blanks > 0 &&
    text[blanks - 1] !== "\n" &&
    /^(?:$|[)\]}\n;,:\s])/.test(text.slice(last.to, last.to + 1))
  )
    from = blanks;
  return [...(far ? [far] : []), { from, to, insert: "" }];
}

/** where the sign `after` ends that follows `pos`, blanks aside; `pos` when it is not there */
function endOfSign(
  text: string,
  pos: number,
  after: string | string[] = []
): number {
  const at = pos + /^\s*/.exec(text.slice(pos))![0].length;
  const sign = [after].flat().find((s) => text.startsWith(s, at));
  return sign ? at + sign.length : pos;
}

/**
 * the sign `glue` of a run, where a comment is between the two (`let x = 1, // one`, and `y = 2` on the next line; `-> /* c *\/ int`), with the
 * blank space before it
 */
function signBeforeComment(
  { slot, first, others }: Run,
  text: string,
  table: BlockTable,
  glue: string
): TextChange | null {
  const from = others.reduce(
    (at, n) => (n.to <= first.from ? Math.max(at, n.to) : at),
    slot.owner.from
  );
  const gap = text.slice(from, first.from);
  const isSign = (at: number): boolean =>
    gap.slice(at, at + glue.length).toUpperCase() === glue.toUpperCase() &&
    !(/^\w/.test(glue) && /\w/.test(gap.charAt(at - 1))) &&
    onlyComments(table, gap.slice(at + glue.length));
  let at = 0;
  while (at < gap.length && !isSign(at)) at++;
  if (at === gap.length) return null;
  // (what is before the sign may be a line comment: its line ends there)
  const before = gap.slice(0, at).trimEnd();
  const line = before.slice(before.lastIndexOf("\n") + 1);
  const start =
    table.lineComment && line.includes(table.lineComment) ? at : before.length;
  return { from: from + start, to: from + at + glue.length, insert: "" };
}

/** the signs of a list whose blocks all go while a comment stays (`let a, b /* c *\/, d`, `x = /* c *\/ 1`): no run is the whole list */
function signsLeft(
  runs: Run[],
  go: Set<BNode>,
  text: string,
  table: BlockTable
): TextChange[] {
  const { slot } = runs[0];
  const row = rowOf(slot, table);
  const only = slot.nodes.filter((n) => !go.has(n));
  if (!only.length || only.some((n) => n.kind !== "comment")) return [];
  const sign =
    slot.glue && !row?.keepSign
      ? signBeforeComment(runs[0], text, table, slot.glue)
      : null;
  const { to } = slot.nodes[slot.nodes.length - 1];
  const end = endOfSign(text, to, row?.after);
  return [
    ...(sign ? [sign] : []),
    ...(end > to ? [{ from: to, to: end, insert: "" }] : []),
  ];
}

/**
 * A list whose blocks each have a place (`for (a; b; c)`): the sign between two places stays, whoever goes, also where it is the end of a
 * block (`int i = 0;`). In one place there can be several blocks with commas (`i++, j--`).
 */
function removeFromPlaces(
  slot: Slot,
  go: Set<BNode>,
  text: string,
  sign: string
): TextChange[] {
  const places: BNode[][] = [];
  let last: BNode | undefined;
  for (const n of slot.nodes) {
    if (last && !text.slice(last.to - 1, n.from).includes(sign))
      places[places.length - 1].push(n);
    else places.push([n]);
    last = n;
  }
  return places.flatMap((ns) => {
    const end = ns[ns.length - 1].to;
    const to = text[end - 1] === sign ? end - 1 : end;
    const kept = ns.filter((n) => !go.has(n)).pop();
    if (!kept)
      return [{ from: blanksBefore(text, ns[0].from), to, insert: "" }];
    const before = ns.slice(0, ns.indexOf(kept));
    return [
      ...before.flatMap((n, i) =>
        go.has(n) ? [{ from: n.from, to: ns[i + 1].from, insert: "" }] : []
      ),
      ...(kept === ns[ns.length - 1]
        ? []
        : [{ from: kept.to, to, insert: "" }]),
    ];
  });
}

/** what the table says of `slot` */
const rowOf = (slot: Slot, table: BlockTable) =>
  table.nodes[slot.owner.rowKey ?? ""]?.slots?.find(
    (s) => s.name === slot.name
  );

/** where the sign `glue` of the part at `pos` begins, with the blank space before it; -1 when something else is before the part */
function signBefore(text: string, pos: number, glue: string): number {
  const before = text.slice(0, pos).trimEnd();
  const at = before.length - glue.length;
  // (a language that reads its words in any case, SQL)
  if (at <= 0 || before.slice(at).toUpperCase() !== glue.toUpperCase())
    return -1;
  if (/^\w/.test(glue) && /\w/.test(before[at - 1])) return -1;
  return before.slice(0, at).trimEnd().length;
}

function removeRun(run: Run, text: string, table: BlockTable): TextChange[] {
  const beside = run.slot.tight ? removeBesideSign(run, text) : undefined;
  if (beside) return [beside];
  if (run.comma !== undefined)
    return [removeBeforeComma(run.comma, run, text, table)];
  if (run.next)
    return [clearLineEnd(run, text) ?? removeUpTo(run.next, run, text)];
  if (run.prev) return [removeAfter(run.prev, run, text, table)];
  return removeWholeList(run, text, table);
}

/**
 * The text changes that remove several blocks (none inside another) from their lists, all against the text they were parsed from.
 * Roots: see rootRemovals. In any other list the blocks to go are taken in runs of neighbours, and each run is one change, so
 * that the separators come out as if the blocks had been removed one at a time and the list printed again (what the old editor
 * does: it removes the child from a copy of the tree and prints the parent): a run that has a kept block after it goes with
 * the separator up to that block (`f(a, b, c)` minus `a`: `f(b, c)`; minus `a` and `b`: `f(c)`); a run at the end goes with the
 * separator before it, from the end of the kept block before it (`f(a)` from minus `b` and `c`; never `(+ 1 )` or `f(a, )`); a
 * run that is the whole list goes with the blanks before it on its line (`(h 4)` minus `4`: `(h)`), or with the sign it is written with
 * (`def f() -> int:` minus `int`: `def f():`). Comments that stay are not in the way: a comma before or after them that has nothing to separate
 * any more goes, and what follows a line comment stays on a line below it. A comment that goes leaves the comma after it to the block before.
 * `refilled`: a list that blocks are written into at the same time (a move inside it): it keeps its signs.
 */
export function removeChanges(
  nodes: BNode[],
  source: string,
  table: BlockTable,
  refilled?: Slot
): TextChange[] {
  // (a `\` at the end of a line is read as a space, one for one, so that the positions hold: left behind alone, `f(a, \)`, it is an error)
  const text = table.lineContinues ? source.replace(/\\(?=\n)/g, " ") : source;
  const roots = nodes.filter((n) => !n.slot);
  const listed = new Set(nodes.filter((n) => !!n.slot));
  const slots = new Set([...listed].map((n) => n.slot!));
  return [
    ...rootRemovals(roots, source).values(),
    ...[...slots].flatMap((slot) => {
      const row = rowOf(slot, table);
      if (row?.places) return removeFromPlaces(slot, listed, text, row.places);
      const runs = runsOf(slot, listed, text, table);
      const changes = [
        ...runs.flatMap((run) => removeRun(run, text, table)),
        ...(slot === refilled ? [] : signsLeft(runs, listed, text, table)),
      ];
      const taken = (at: number): boolean =>
        changes.some((c) => c.from <= at && at < c.to);
      return [
        ...changes,
        ...commasLeft(slot, listed, text, table, taken).map((at) => ({
          from: at,
          to: at + 1,
          insert: "",
        })),
      ];
    }),
  ];
}

/** the brackets that close, in the order of `([{` */
const CLOSING = ")]}";

/**
 * Where the closing bracket of the empty list `slot` is, or -1: the list has no brackets, and nothing says where its first block goes.
 * A slot that takes the items of a node (`ParamList`, `ArgList`, a CSS `Block`) has the brackets of that node, which the tree holds even
 * when there is nothing in it; one that takes whatever the block has (`[]`, `{}`, `(f)`) has those of the block itself, unless they are
 * another slot's (the `}` of `function f() { g(); }` is its body's). A block that is a pair of brackets with nothing in it (the body of an
 * `enum`) has no such node: the brackets are its own.
 */
function closingBracket(
  text: string,
  slot: Slot,
  tree: Tree,
  table: BlockTable
): number {
  const { from, to, slots, rowKey } = slot.owner;
  const rows = table.nodes[rowKey ?? ""]?.slots ?? [];
  const own = rows.filter((s) => s.name === slot.name);
  const other = rows.filter((s) => s.name !== slot.name);
  const taken = slots.filter((s) => s !== slot).flatMap((s) => s.nodes);
  /** the last bracket of the first node that `of` take their items from, not looking into the blocks of the other lists */
  const bracketOf = (of: typeof rows): number => {
    const names = of
      .flatMap((s) => (s.take === "*" ? [] : s.take))
      .map((t) => t.split("#")[0]);
    let at = -1;
    tree.iterate({
      from,
      to,
      enter(n) {
        if (at >= 0) return false;
        if (n.from < from || n.to > to) return true; // (what is around the block)
        if (taken.some((b) => b.from <= n.from && b.to >= n.to)) return false;
        if (names.includes(n.name) && CLOSING.includes(text[n.to - 1]))
          at = n.to - 1;
        return at < 0;
      },
    });
    return at;
  };
  const last = to - 1;
  if (own.some((s) => s.take !== "*")) {
    const at = bracketOf(own);
    const pair = CLOSING["([{".indexOf(text[from])];
    return at < 0 && !taken.length && pair && text[last] === pair ? last : at;
  }
  return CLOSING.includes(text[last]) &&
    !taken.some((b) => b.from <= last && b.to >= to) &&
    bracketOf(other) !== last
    ? last
    : -1;
}

/**
 * Where the part of the block before the empty list `slot` ends, closing brackets and all (after the `)` of `def f(a)`, for what it returns);
 * with nothing before it, after the word the block starts with (`return`). -1: neither.
 */
function endOfPartBefore(
  text: string,
  slot: Slot,
  tree: Tree,
  table: BlockTable
): number {
  const o = slot.owner;
  const before = o.slots.slice(0, o.slots.indexOf(slot)).reverse();
  let empty = false;
  // (past the brackets that are the block's own: `catch (E e)`, or the `()` of an empty list on the way, `func f()`)
  const pastBrackets = (end: number): number => {
    const own = (empty ? /^\s*\([^()]*\)/ : /^\s*\)/).exec(
      text.slice(end, o.to)
    );
    return own ? end + own[0].length : end;
  };
  for (const s of before) {
    if (!s.nodes.length) {
      const at = s.kind === "list" ? closingBracket(text, s, tree, table) : -1;
      if (at >= 0) return at + 1;
      empty = true;
      continue;
    }
    // (out of the nodes that hold this part and nothing of the other slots: the `ParamList` around the parameters)
    const others = o.slots.filter((x) => x !== s).flatMap((x) => x.nodes);
    let end = s.nodes[s.nodes.length - 1].to;
    let n = tree.resolveInner(end, -1);
    while (
      n.from >= o.from &&
      n.to <= o.to &&
      n.to - n.from < o.to - o.from &&
      !others.some((x) => x.from < n.to && x.to > n.from)
    ) {
      end = Math.max(end, n.to);
      if (!n.parent) break;
      n = n.parent;
    }
    return pastBrackets(end);
  }
  const word = table.nodes[o.rowKey ?? ""]?.keyword;
  return word && text.startsWith(word, o.from)
    ? pastBrackets(o.from + word.length)
    : -1;
}

/**
 * The text change that inserts `snippet` into an EMPTY list slot (`tree` is the parse of `text`): where the language says
 * (`BlockTable.emptyChange`), else before the closing bracket of the list, else, with the signs it needs (`first`, `before`), after the part of
 * the block before it. A list with neither takes no first block: it throws.
 */
export function insertEmptyChange(
  text: string,
  slot: Slot,
  snippet: string,
  tree: Tree,
  table: BlockTable
): TextChange {
  const o = slot.owner;
  const own = table.emptyChange?.(slot, text, snippet);
  if (own) return own;
  // a list with no brackets of its own (a `split`'s rest): right after its place, after a space
  if (table.nodes[o.rowKey ?? ""]?.openList)
    return { from: o.to, to: o.to, insert: " " + snippet };
  const at = closingBracket(text, slot, tree, table);
  const row = rowOf(slot, table);
  const first =
    row?.first ??
    (row?.before && !row.keepSign ? (s: string) => row.before + s : false);
  if (at < 0 && first) {
    const end = endOfPartBefore(text, slot, tree, table);
    if (end >= 0) return { from: end, to: end, insert: first(snippet) };
  }
  if (at < 0)
    throw new Error(
      `there is no place for a block in the empty ${slot.name} of a ${o.kind}`
    );
  // (after a comment on a line of its own, with the bracket on the next: a line of its own too)
  const end = text.slice(0, at).trimEnd().length;
  const [, indent, last] = /^([ \t]*)(.*)$/.exec(
    text.slice(text.lastIndexOf("\n", end - 1) + 1, end)
  )!;
  if (last && onlyComments(table, last) && text.slice(end, at).includes("\n"))
    return { from: end, to: end, insert: "\n" + indent + snippet };
  // (`{ }`: a space on either side)
  if (/^[([{] $/.test(text.slice(at - 2, at)))
    return { from: at, to: at, insert: snippet + " " };
  const pad = /[\s([{]/.test(text[at - 1]) ? "" : " ";
  return { from: at, to: at, insert: pad + snippet };
}

/**
 * A `separatorFor` for statement lists: a newline and the indentation of the first
 * statement; or `inline` when that statement is not first on its line (`{ a(); b(); }`), if given.
 */
export const lineSeparator =
  (inline?: string) =>
  (slot: ReadonlySlot, text: string): string | undefined => {
    if (slot.name !== "body" || !slot.nodes.length) return undefined;
    const at = slot.nodes[0].from;
    const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
    return inline !== undefined && /\S/.test(before)
      ? inline
      : "\n" + before.replace(/\S.*$/, "");
  };

/** the source of template `name`: holes become the table's blank; also the offset of the first hole (-1: none) */
export function fillTemplate(
  table: BlockTable,
  name: string,
  indent = ""
): { text: string; hole: number; kind: string; stmt: boolean } {
  const t = table.templates?.[name];
  if (!t) throw new Error(`no template ${name}`);
  const blank = table.blank ?? DEFAULT_BLANK;
  let hole = -1;
  let text = "";
  let last = 0;
  for (const m of t.text.matchAll(/\$\{[^}]*\}/g)) {
    text += t.text.slice(last, m.index);
    if (hole < 0) hole = text.length;
    // `${label|text}`: a hole that cannot be the blank (a Python name) shows `text` instead
    text += m[0].includes("|") ? m[0].slice(m[0].indexOf("|") + 1, -1) : blank;
    last = (m.index as number) + m[0].length;
  }
  text += t.text.slice(last);
  if (indent) {
    // the indentation applies to every line after the first: move the hole offset with it
    const before = text.slice(0, hole < 0 ? 0 : hole);
    const extra = (before.match(/\n/g) ?? []).length * indent.length;
    text = text.replace(/\n/g, "\n" + indent);
    if (hole >= 0) hole += extra;
  }
  return { text, hole, kind: t.kind, stmt: !!t.stmt };
}
