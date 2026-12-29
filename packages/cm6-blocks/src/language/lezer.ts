/*
 * ONE adapter from any Lezer parser to the block tree, driven by a
 * table (see doc/experiments/cm6-direct-tree.md, "Second idea"). Nothing here
 * knows a language. A Lezer node type that is in the table is a block; one that
 * is not is looked through (its children go to the parent's slots) unless it is
 * a leaf, which is punctuation or a keyword and is dropped (the table's
 * `keyword` says what is drawn at the head).
 *
 * What a block says of itself is in describe.ts; the text changes that write into and remove from its lists are in writing.ts.
 */
import type { Messages } from "../feedback/messages";
import { describeNode } from "./describe";
import { withoutSkippedRules } from "./skipped-rules";
import type { Parser, SyntaxNode, SyntaxNodeRef, Tree } from "@lezer/common";
import type { Extension } from "@codemirror/state";
import { BlockNode, makeNode } from "../model/node";
import type {
  BNode,
  Language,
  ReadonlyNode,
  ReadonlySlot,
  Slot,
  TextChange,
  TextSource,
} from "../model/types";

export interface BlockRow {
  kind: string; // BNode.kind
  label: string; // what it is called aloud
  /** what a screenreader says, with `${slot}` (its content), `${slot.length}`, `${slot.length|one|many}`, `${value}`; default: the label and counts */
  describe?: string;
  /** the slot that stays in sight when the block is collapsed (an element's name): with nothing in the others, it does not collapse */
  collapsedShows?: string;
  /**
   * The children that are slots, in text order. `take` picks Lezer children by
   * type name (a block, or a type looked through on the way to it), by overall
   * position "#n" among the block children, by "Type#n" (the n-th child that
   * has that type on its way), or "*" (whatever no other slot took).
   */
  slots?: {
    name: string;
    kind: "one" | "list";
    take: string[] | "*";
    /** the text between the children is drawn as pieces (see `Slot.pieces`) */ pieces?: boolean;
    /** a sign in this list that needs no separator (see `Slot.tight`) */ tight?: string;
    /** what is between two blocks of this list (`" = "`), when the table's `separators` do not say it: written with a new block, removed with an old one */ sep?: string;
    /** text put before a node written into this slot when it was missing (`" = "`) */ before?: string;
    /** signs that may stand in place of `before` (`?.` for `.`), or no sign at all: what is there is drawn */ or?: string[];
    /**
     * how the first block is written into this list when it is empty and has no brackets of its own (first-block.ts), right after the part of
     * the block before it; default: with the sign `before`, if there is one. `false`: the list takes no first block.
     */ first?: ((snippet: string) => string) | false;
    /** a sign after the blocks of this list that is there only with them (the `;` of C#'s `string S { get; } = "a";`): it goes when all of them go. More than one: whichever is there */ after?:
      string | string[];
    /** the sign (`before`) is written also where the list is empty (`extend t using x: end`): it stays when the list is emptied */ keepSign?: boolean;
    /** no comment can be written between this list's items (the attributes of a tag), so none is filed here */ noComments?: boolean;
    /**
     * a list that cannot be empty (a CSS rule's selectors): deleting all of it leaves the blank. Where that depends on what is around it, a
     * function of the text and the range of the blocks: what is left there, or `false` (`v => 1` leaves `() => 1`, and `(v) => 1` is right already)
     */ required?:
      boolean | ((text: string, from: number, to: number) => string | false);
    /**
     * the blocks of this list are operands with their operators between them, blocks too (`+ b`): an operand that goes without an operator
     * beside it leaves the blank. "optional": it leaves nothing (`0..9`, `0..`), but an operator alone still stays
     */ operands?: boolean | "optional";
    /**
     * what one block that goes leaves where the rest of the list cannot do without it (the `SELECT` of a query, the first `case` of a
     * `switch`): a text in its place, or the change that takes it out. `prev` and `next` are the blocks beside it that stay. Undefined: the
     * list closes up. When all of the list goes it is for `required` to say.
     */ needed?: (at: {
      text: string;
      node: BNode;
      prev?: BNode;
      next?: BNode;
    }) => string | TextChange | undefined;
    /** the sign between places that each mean something else (the `;` of `for (a; b; c)`): it stays when the block of a place goes */ places?: string;
    /** signs that may be between two blocks of this list, beside the one that is written (Lua's `{ 1; 2 }`) */ alsoBetween?: string;
    /**
     * the block of this place says how the rest of its owner is read (`<script>`: what is in it is no HTML): the user cannot take it away
     * where what is left would not parse
     */ rules?: boolean;
    /** the text left here when what has to be there is deleted, where the table's `blank` is not valid (an XML tag name) */ blank?: string;
  }[];
  leaf?: boolean; // a value: its source text is its value
  /** only a block when it is a direct child of the tree's top (comments: not inside other blocks) */
  topLevelOnly?: boolean;
  dataType?: string;
  keyword?: string; // text drawn at its head
  /** bare tokens of the Lezer node that are drawn as modifier words before the keyword (`async`, `static`, `get`) */
  modifiers?: string[];
  /**
   * Words of the block's own text that are not drawn, on purpose: its shape says them (`end`), or the language's stylesheet draws them.
   * Every other word that is not in a slot, and that no `keyword`, `modifiers` or `before` draws, is drawn where it is written.
   */
  quiet?: string[];
  /** signs of the block's own text that are drawn where they are written, like the words (the `...` of `f(a...)`); no other sign is */
  shows?: string[];
  brackets?: boolean; // read "()" or "[]" from its first character
  /** the parser's node ends with the line break after it (a C++ directive): the block ends before the blank space */
  trimEnd?: boolean;
  /** the parser's node starts with the blank space before it (a YAML mapping): the block starts after that */
  trimStart?: boolean;
  /** a sign that ends the block although the parser's node stops before it (the `;` after a C++ class): only blank space between */
  suffix?: string;
  /** EXPERIMENTAL (may change after 1.0).
   * The block is a list with no closing bracket whose node ends at its last item. When that item starts its line, the comments after it on the
   * line are part of the block, and so that item's, as those after the other items are (`SELECT a, -- x` and `b -- y` on the next line). On one
   * line with the rest, such a comment is after the whole block.
   */
  lastComment?: boolean;
  /**
   * the text that a block of this row leaves where a block has to be (a "one" slot whose own row has no `blank`), when the table's `blank` is
   * not valid there: `{ }` for a body, `=` for `+=`; "" leaves nothing (`not`). A function of the block's own text, where that says it
   */
  blank?: string | ((own: string) => string);
  /** EXPERIMENTAL (may change after 1.0).
   * Some of the node's blocks make groups, that go into list slot `slot` as nodes of table row `row`:
   *  - `tokens`: each bare token (`elif`, `else`, `except`) starts a group (its keyword is the token) of the
   *    blocks after it, up to the next token;
   *  - `sep`: groups of the blocks between bare `sep` tokens (the `,` of a dict: key and value).
   * Blocks before the first token go to the node's own slots as usual.
   *
   * With `sep`: `within` names a child of the node whose tokens and blocks are the grouped ones (a call's `ArgList`; blocks outside it stay
   * with the node's own slots), `after` a token before which blocks stay with them (the `:` of a CSS declaration), `keep` says that the
   * blocks of the first or the last group do (the 5 of `x = y = 5`), and `bare` puts a group of one block (or: of one block of these rows)
   * into the slot as that block, with no group around it.
   */
  groups?: {
    slot: string;
    row: string;
    tokens?: string[];
    sep?: string;
    /** chunks that follow one of these tokens (`from`) stay with the node's own slots */ own?: string[];
    within?: string;
    after?: string;
    keep?: "first" | "last";
    bare?: boolean | string[];
  };
  /** EXPERIMENTAL (may change after 1.0).
   * The node is a flat run of tokens whose parts Lezer gives no node (Python's `import a.b as c, d`): its children are cut at the
   * `delims` tokens, and what lies between two delimiters (comments aside) is ONE leaf block of table row `row`, with its source text as
   * its value. A slot can take a chunk by the delimiter that precedes it (`@prev:as`, `@prev:from`; the start of the node is no delimiter).
   */
  chunks?: { delims: string[]; row: string };
  /** EXPERIMENTAL (may change after 1.0).
   * The sibling token of this name right after the node is part of the block (Java's `case 1` and the `:` that Lezer leaves beside it),
   * so that the two are moved and removed together. A slot of this row cannot take children by `@before` / `@after`.
   */
  through?: string;
  /** EXPERIMENTAL (may change after 1.0).
   * The node is NOT a block: it is spread into its parent's candidates (the head of a Scheme `define`: `(f a b)`).
   * Its first child (comments aside) goes to the parent as itself, marked "SplitHead"; the children after it are wrapped in ONE block of
   * table row `rest` (marked "SplitRest"), whose range is from the first of them to the end of the last (zero width at the end of the first
   * child when there are none), and which is not written with brackets of its own.
   */
  split?: { rest: string };
  /** EXPERIMENTAL (may change after 1.0).
   * The list of this block has no brackets of its own (the `rest` of a `split`): an empty one is written right after the block's (zero
   * width) place, after a space.
   */
  openList?: boolean;
}

/** how a language writes strings, comments and brackets: what typing and pasting need to know */
export interface Syntax {
  /** what is typed in pairs, and wraps a selection (default: `([{` and no quotes) */
  pairs?: { brackets?: string; quotes?: string };
  /** what opens and closes a block comment */
  blockComment?: [string, string];
  /**
   * a character that may stand any number of times inside the opening sign, before its last character, and then as many times after the
   * first one of the closing sign (`=` in Lua: `--[[ ]]`, `--[==[ ]==]`)
   */
  commentLevel?: string;
  /** the characters that delimit a string (default: both quotes and the backtick) */
  strings?: string;
  /** those of them whose string may run over several lines (default: the backtick) */
  multiline?: string;
  /** a quote written three times opens a string that runs over lines */
  tripleQuotes?: boolean;
  /** letters that may stand right before a string's opening quote */
  stringPrefix?: RegExp;
  /** a backslash before a character makes it a character literal (`#\\(`), so it opens nothing */
  charLiterals?: boolean;
}

/** what stands for a part that has to be there and is not, unless the table has its own `blank` */
export const DEFAULT_BLANK = "___";

/** a word of a program's text, as a regular expression */
const WORD = "[\\p{L}_$][\\p{L}\\p{N}_$]*";

export interface BlockTable {
  /** the language's name: the editor gets the class `blocks-lang-<lang>`, so a style sheet can draw a language its own way */
  lang?: string;
  nodes: Record<string, BlockRow>;
  syntax?: Syntax;
  /**
   * OPTIONAL: CodeMirror extensions that go with the language and that the editor adds to its own: its highlighting and indentation
   * in text mode, from a plain CodeMirror language package.
   */
  extensions?: Extension[];
  /**
   * OPTIONAL: `changes` are about to be made to `text`: the same changes, with whatever the language needs added so that no statement
   * runs into its neighbour (JavaScript's `;`)
   */
  adjustChanges?: (
    text: string,
    changes: readonly TextChange[]
  ) => TextChange[];
  /**
   * OPTIONAL: whether `node` of `text` is a parse error although the parser did not mark it as one (an HTML closing tag that closes nothing).
   * A damaged node is drawn as an "error" block, and counts as the parser's own errors do.
   */
  damaged?(node: SyntaxNodeRef, text: string): boolean;
  /**
   * OPTIONAL: whether `node`, which the parser marked as a parse error, is nothing wrong after all (C++: the line break that a
   * directive on the last line does not have). It is not drawn and does not count.
   */
  harmless?(node: SyntaxNodeRef): boolean;
  /**
   * OPTIONAL: sibling Lezer nodes of these names that follow one another are ONE leaf block of table row `row` (the text of HTML and the
   * `&amp;` in it), without the blank space at its ends; a run of blank space alone is no block.
   */
  textRuns?: { names: string[]; row: string };
  /**
   * OPTIONAL: the change that writes `snippet` into the EMPTY list `slot` (`text` is the source its offsets are of); undefined: the editor's
   * own rule, before the closing bracket of the list. A list with no brackets of its own that has no rule here takes no block.
   */
  emptyChange?(
    slot: ReadonlySlot,
    text: string,
    snippet: string
  ): TextChange | undefined;
  /** types drawn as their own text ("unknown" leaf) */
  opaque?: string[];
  /**
   * Blocks that can be WRITTEN without having been parsed: name -> source text with holes
   * `${name}` (each hole becomes `blank`). `kind` is the kind of the block it makes (checked by
   * the tests); `stmt` marks a template that is a statement (it goes into a statement list).
   */
  templates?: Record<string, { text: string; kind: string; stmt?: boolean }>;
  /** names of the list slots that hold statements (none given: every list slot takes every template) */
  statementSlots?: string[];
  /**
   * OPTIONAL: the words the language's `describe` says that are not in a row (default: English): the joiner of a list (`${slot.and}`),
   * what an unparsed block is called, how a leaf reads ("1, a number") and how a block with no template reads ("call with 2 args")
   */
  words?: {
    and?: string;
    unparsed?: string;
    leaf?: (value: string, label: string) => string;
    compound?: (label: string, parts: string) => string;
  };
  /** OPTIONAL: what the editor says (announcements, refusals, the program summary), in this language's words: see messages.ts (default: English) */
  messages?: Partial<Messages>;
  /** words that no block draws, on purpose (see `BlockRow.quiet`); true: none is drawn (the name in an element's closing tag) */
  quiet?: string[] | true;
  /** put after an expression written where a statement goes (`;` in JavaScript) */
  statementSuffix?: string;
  /** text put where a node that has to be there (a "one" slot) is deleted; default `___` (`DEFAULT_BLANK`) */
  blank?: string;
  /**
   * OPTIONAL: the language's own stylesheet (its look: rules under the class `blocks-lang-<lang>`, or for the kinds only it has). A language
   * file imports it as text (`import css from "./css/<lang>.css"`) and puts it here; the editor injects it with the core sheet, once per root.
   */
  css?: string;
  /** the language has no comments (JSON): none can be written on a block */
  noComments?: boolean;
  /** the sign that starts a line comment (`;`, `//`, `#`): used to write a comment above a block */
  lineComment?: string;
  /** another sign that starts a line comment, where it does (PHP's `#`, but not `#[`: `/#(?!\[)/`) */
  otherLineComment?: RegExp;
  /** the sign that starts a directive, where the table has directives as comments (C#'s `#region`) */
  directive?: string;
  /** a `\` at the end of a line goes on to the next line (Python, C++): between blocks it is blank space, and goes with it */
  lineContinues?: boolean;
  /**
   * OPTIONAL: which block a comment goes with. Absent, the generic rule holds: a comment after a block on its line goes with that block, else
   * a comment directly above a block (only a line break between) goes with the block below; a blank line breaks it. The rule is asked for
   * every comment block (not the made-up comments inside a block that has no list); `before` / `after` are the siblings next to the comment
   * when they are blocks (not comments or errors), `siblings` all of the list. Return the sibling it goes with, `null` for none, or
   * "default" for the generic rule. Association is derived from the tree and the text, so drawing, editing, move, cut, copy and paste follow it.
   */
  attach?: (ctx: {
    comment: ReadonlyNode;
    before: ReadonlyNode | null;
    after: ReadonlyNode | null;
    siblings: readonly ReadonlyNode[];
    text: TextSource;
  }) => ReadonlyNode | null | "default";
  /** EXPERIMENTAL (may change after 1.0).
   * Lezer nodes that hold a comma list of items some of which are written `name [: type] OP value` with no node of their own
   * (Python's `ParamList`: `final=False`, `a: int = 1`). Keyed by the Lezer node name: such an item is ONE
   * block of table row `row` (its parts tagged "PairName", "PairType" (what came from a `TypeDef`), "PairValue" for the slots to take).
   * `typed` is the row of an item that has a type and no OP (`a: int`); without it the name and the type are two items of the list.
   */
  pairs?: Record<string, { op: string; row: string; typed?: string }>;
  /** EXPERIMENTAL (may change after 1.0).
   * Bare tokens that belong to the block after them, which the grammar gives no node of their own (the `*` of Python's `*args`): the token
   * and that block are ONE block of the row given for the token's name. A token with no block right after it (`def f(a, *, b)`) is none.
   * Where the node after it (comments aside) is of that row already, the token is the start of that block (the `-` of an item in YAML).
   */
  signs?: Record<string, string>;
  /** EXPERIMENTAL (may change after 1.0).
   * Lezer nodes that are not blocks themselves but hold runs of children that the grammar gives no node (the steps of a CSS `@keyframes`:
   * selectors and their braces). Keyed by the Lezer node name: the blocks up to and including a child named `end` are ONE block of table
   * row `row`, from the first of them to the end of that child (comments before the first stay outside).
   */
  runs?: Record<string, { end: string; row: string }>;
  /** how elements of a list are separated, by list-slot name or node kind */
  separators?: Record<string, string>;
  /**
   * OPTIONAL: for a language in which the lines of every block, those of a string too, are indented with it (YAML). The blank space that the
   * lines of `block` (after its first) have because of where it is when it stands at `pos` of `text`: it is taken off when the block leaves,
   * and that of the new place is put on. Absent: the indentation of the line, and the lines inside a string stay as they are.
   */
  indentation?(text: string, pos: number, block: string): string;
  /** a list may end in a comma, and has to where a line ends (Go): the comma before a comment is kept when what came after the comment goes */
  trailingComma?: boolean;
  /** OPTIONAL: the row (a key of `nodes`) of a Lezer node whose name alone does not say it; undefined: the node's name */
  kindOf?(node: SyntaxNode, text: string): string | undefined;
  /** OPTIONAL: what is written between the items of a list slot; undefined: `separators`, else a space (see `lineSeparator`) */
  separatorFor?(slot: ReadonlySlot, text: string): string | undefined;
  /** OPTIONAL: what a block of a statement list needs after its own text when another block is written after it (CSS: `;`) */
  terminator?(block: string): string;
  /** OPTIONAL: a sentence for the parse error at `from`..`to` of `text`; undefined: the editor's own */
  explain?(text: string, from: number, to: number): string | undefined;
  /**
   * OPTIONAL: other spoken languages the editor can say this language in, by code ("es"): the table's own words are the base language
   * (`baseLocale`, English by default). A host picks one with the editor's `locale` option or `ed.setLocale`; see `Locale`, `localized`.
   */
  locales?: Record<string, Locale>;
  /** the code and name of the table's own words (default `en`, "English") */
  baseLocale?: { code: string; name: string };
  /** the locale a new editor starts in when its options give none (default: the base language) */
  defaultLocale?: string;
}

/**
 * The words of one spoken language for a table: what a block is called and how a screen reader says it (`nodes`, over the rows of the same
 * name: only `label` and `describe` are taken), the table's `words`, the editor's `messages` and the explanation of a parse error (`explain`).
 * What a locale does not give is the table's (English).
 */
export interface Locale {
  /** the language's name in itself ("Español"), for a menu */
  name: string;
  nodes?: Record<string, { label?: string; describe?: string }>;
  words?: BlockTable["words"];
  messages?: Partial<Messages>;
  /** replaces the table's `explain` */
  explain?(text: string, from: number, to: number): string | undefined;
}

/** a table with more locales (the table itself is not changed): a translation pack is added to a language this way */
export function withLocales(
  table: BlockTable,
  more: Record<string, Locale>,
  defaultLocale?: string
): BlockTable {
  return {
    ...table,
    locales: { ...table.locales, ...more },
    ...(defaultLocale ? { defaultLocale } : {}),
  };
}

/**
 * The spoken languages on offer, the table's own first: those of the table's `locales` and of the editor packs (`editorLocales`), each
 * once, `{ code, name }`. A code that only the table has says the editor in English; one that only a pack has says the blocks in English.
 */
export function localesOf(
  table: BlockTable,
  editorLocales?: Record<string, { name: string }>
): { code: string; name: string }[] {
  const base = table.baseLocale ?? { code: "en", name: "English" };
  const out = [base];
  const add = (code: string, name: string): void => {
    if (!out.some((l) => l.code === code)) out.push({ code, name });
  };
  for (const [code, l] of Object.entries(editorLocales ?? {}))
    add(code, l.name);
  for (const [code, l] of Object.entries(table.locales ?? {}))
    add(code, l.name);
  return out;
}

/** the table said in `code`: the table's own words over the locale's. An unknown code, or the base language's, is the table itself */
export function localized(table: BlockTable, code?: string): BlockTable {
  const want = code ?? table.defaultLocale;
  const loc = want ? table.locales?.[want] : undefined;
  if (!loc) return table;
  const nodes: Record<string, BlockRow> = {};
  for (const [name, row] of Object.entries(table.nodes)) {
    const w = loc.nodes?.[name];
    nodes[name] = w
      ? {
          ...row,
          ...(w.label !== undefined ? { label: w.label } : {}),
          ...("describe" in w ? { describe: w.describe } : {}),
        }
      : row;
  }
  return {
    ...table,
    nodes,
    words: loc.words ?? table.words,
    messages: loc.messages ?? table.messages,
    explain: loc.explain ?? table.explain,
  };
}

export type LezerLanguage = Language & {
  /** where the comments of `text` are, as [from, to] */
  comments(text: string): [number, number][];
  table: BlockTable;
  /**
   * Blocks for the top-level nodes of an already parsed `tree` of `text`.
   * `keep(from, to)` may hand back an existing node for a top-level Lezer node
   * with that range; it is used as is (and not read again).
   */
  fromTree(
    tree: Tree,
    text: string,
    keep?: (from: number, to: number, key: string) => BNode | null,
    /**
     * Called for a top-level node that `keep` did not take, before it is built; with `inner` also given, `inner` may then
     * hand back an old node for a block INSIDE it (an "anchor": not built again, used as is), see anchors.ts.
     */
    enter?: (from: number, to: number, key: string) => void,
    inner?: (c: InnerCand) => BNode | null,
    /**
     * Called for each top-level child of the tree BEFORE its table row is looked for (`kindOf` costs): an old node it hands
     * back is used as it is, and the child is not read at all. What `keep` does, without the check of the row.
     */
    skip?: (from: number, to: number) => BNode | null
  ): BNode[];
};

/** a block about to be built inside another one: where it is, its table row, and the window (from the start of the block before it to the end of the one after it) */
export interface InnerCand {
  from: number;
  to: number;
  key: string;
  win: [number, number];
  /** how deep it will be (a top-level block is level 1) */
  level: number;
}

interface Cand {
  /** a top-level block the editor took over from the old tree without reading this part of the new one (see `fromTree`'s `skip`) */
  pre?: BNode;
  node: SyntaxNode;
  key: string;
  path: string[];
  /** set while an `inner` keeper is given: the block before's start to the block after's end (or the owner's own ends) */
  win?: [number, number];
  /** a block made of candidates that Lezer has no node for (the `rest` of a `split`): its members, comments included */
  members?: Cand[];
}

/** a sign and the node that it is the start of (see `BlockTable.signs`) */
interface Begun {
  sign: SyntaxNode;
  node: SyntaxNode;
  comments: SyntaxNode[];
}

/** does `text` end in the sign or word `sign` of a list, blanks aside (in any case, as SQL's words)? */
function endsInSign(text: string, sign: string): boolean {
  const words = sign.split(/\s+/).map((w) => w.replace(/\W/g, "\\$&"));
  const edge = /^\w/.test(sign) ? "\\b" : "";
  return new RegExp(`${edge}${words.join("\\s+")}\\s*$`, "i").test(text);
}

/** a block of `row` with nothing in its slots yet */
function blockOf(row: BlockRow, extra: Partial<BNode>): BNode {
  const slots = row.slots ?? [];
  const b = makeNode(
    row.kind,
    slots.map((s) => [s.name, s.kind]),
    extra
  );
  slots.forEach((sp, i) => {
    if (sp.before?.trim()) b.slots[i].glue = sp.before.trim();
    if (sp.pieces) b.slots[i].pieces = true;
    if (sp.tight) b.slots[i].tight = sp.tight;
  });
  return b;
}

/** where the block of `n` is, and the words of its own: its keyword, modifiers and brackets */
function headOf(
  row: BlockRow,
  n: SyntaxNode,
  text: string,
  offset: number
): Partial<BNode> {
  const head: Partial<BNode> = { from: n.from + offset, to: n.to + offset };
  if (row.keyword) {
    // (only inside the node: a keyword that may be left out, as the `|` of Pyret's first variant, would be found further down the
    // document, and the block would then depend on text outside it. Soak seed 11629)
    const src = text.slice(n.from, n.to);
    // "$first": the node's own first word (`const`, `let`, `var`)
    const word =
      row.keyword === "$first"
        ? (/^\w+/.exec(src) ?? [row.keyword])[0]
        : row.keyword;
    let at = src.indexOf(word);
    // (a language that reads its keywords in any case, SQL: the table's `SELECT` is the source's `select`)
    if (at < 0) at = src.toUpperCase().indexOf(word.toUpperCase());
    head.keyword = word;
    head.keywordTo = n.from + (at >= 0 ? at + word.length : 0) + offset;
  }
  if (row.modifiers) {
    const words: string[] = [];
    for (let part = n.firstChild; part; part = part.nextSibling)
      if (row.modifiers.includes(part.name))
        words.push(text.slice(part.from, part.to));
    if (words.length) head.modifier = words.join(" ");
  }
  if (row.brackets) head.brackets = text[n.from] === "[" ? "[]" : "()";
  return head;
}

type Groups = NonNullable<BlockRow["groups"]>;
/** parts of a node that make one block together (a clause, an entry): `tok` is the token it starts with, if it is by tokens */
interface Group {
  tok?: SyntaxNode;
  members: Cand[];
  /** the separator after it */
  end?: SyntaxNode;
}

/**
 * Where the blocks `members` between two separators are in the text, with what is theirs and no block: the brackets of `(2, 3)`, and the
 * comma of `x, = y = 5` (all that is before the separator `end`; a comment there is a block of the list).
 */
function groupRange(
  n: SyntaxNode,
  { members, end }: Group
): { from: number; to: number } {
  const first = members[0].node;
  const last = members[members.length - 1].node;
  let { from } = first;
  let { to } = last;
  let part = end ? end.prevSibling : n.lastChild;
  while (part && end && part.type.isSkipped) part = part.prevSibling;
  if (part && end) to = Math.max(to, part.to);
  for (; part && part.to > first.from; part = part.prevSibling) {
    if (part.from < last.to && part.to > to) to = part.to;
    if (part.from < from) from = part.from;
  }
  return { from, to };
}

/** the parts `cands` of `n` that `g` puts in groups, and the rest, which go to the node's own slots */
function groupsOf(
  g: Groups,
  n: SyntaxNode,
  cands: readonly Cand[]
): { rest: Cand[]; groups: Group[] } {
  const { tokens } = g;
  const inner = g.within ? n.getChild(g.within) : null;
  const after = g.after ? n.getChild(g.after) : null;
  const toks: SyntaxNode[] = [];
  for (let part = (inner ?? n).firstChild; part; part = part.nextSibling)
    if (tokens ? tokens.includes(part.name) : part.name === g.sep)
      toks.push(part);
  const groups: Group[] = toks.map((tok) =>
    tokens ? { tok, members: [] } : { end: tok, members: [] }
  );
  if (!tokens) groups.push({ members: [] }); // (one more than there are separators)
  const isOwn = ({ node }: Cand): boolean =>
    // (nothing is in a list that is not written: the `()` of Sass's `@include a`)
    (!!g.within && !inner) ||
    (!!inner && (node.from < inner.from || node.to > inner.to)) ||
    (!!after && node.from < after.from) ||
    !!g.own?.includes((node as unknown as { prev?: string }).prev ?? "\0");
  const rest: Cand[] = [];
  for (const cd of cands) {
    if (tokens?.includes(cd.node.name)) continue; // the token itself (a keyword block by the table's kind rule)
    const before = toks.filter((t) => t.from <= cd.node.from).length;
    // (before the first token there is no group)
    const group = groups[tokens ? before - 1 : before] as Group | undefined;
    (group && !isOwn(cd) ? group.members : rest).push(cd);
  }
  const kept = g.keep && (g.keep === "first" ? groups.shift() : groups.pop());
  if (kept) rest.push(...kept.members);
  return {
    rest,
    groups: tokens ? groups : groups.filter((x) => x.members.length),
  };
}

/** the error a grammar whose top node needs content (HTML's, JSON's) puts in a text with nothing in it, empty or blank */
const nothingThere = (n: SyntaxNode): boolean =>
  n.from === n.to &&
  !n.prevSibling &&
  !n.nextSibling &&
  !!n.parent &&
  !n.parent.parent;

/**
 * Is `n`, of the tree of `text`, damage: a parse error of Lezer's, or what the table says is one (`BlockTable.damaged`)? A text with nothing in it has nothing
 * wrong with it.
 */
export const isDamage = (
  table: BlockTable,
  n: SyntaxNodeRef,
  text: string
): boolean =>
  n.type.isError
    ? !nothingThere(n.node) && !table.harmless?.(n)
    : !!table.damaged?.(n, text);

/** the source text a node was built from (undefined if this adapter did not build it): the exact source of every node this adapter built (to print it again) */
export const sourceOf = (n: BNode): string | undefined => n.src;
/** the table key (or "@error" / "@opaque") a node was built from */
export const keyOfNode = (n: BNode): string | undefined => n.rowKey;
/** nodes that are, or contain, a Lezer error node: their shape depends on the error recovery, which depends on the text around them */
export const hasError = (n: BNode): boolean => n.errored === true;

/** `old` takes over what the adapter remembers of `nw` (its source text and error flag); both were built from the same table row */
export function adoptMeta(old: BNode, nw: BNode): void {
  old.src = nw.src;
  old.errored = nw.errored;
}

/**
 * A copy of the tree under `n` with the same ids (a new object for each node and slot, the adapter's marks copied), in ABSOLUTE offsets
 * (as the nodes are in the state `n` is read in: the copy has no root of its own yet). The copy is a PRIVATE one, for a reconcile or an
 * anchor to work on; it is made only for a root that an edit touches. The copy of `n` itself is a child of `parent` in `slot`.
 */
export function cloneTree(
  n: BNode,
  parent: BNode | null,
  slot: Slot | null,
  /** where the root of `n` starts in the state `n` is of (the offsets of a published node are relative to it); absent for a node that is absolute */
  start?: number
): BNode {
  const ss = n.slots;
  const c = new BlockNode(n.id, n.kind);
  const b = n as BlockNode;
  const d = b.ro && start !== undefined ? start : b.ro ? n.from - b.f : 0;
  c.f = b.f + d;
  c.t = b.t + d;
  c.kt = b.kt === undefined ? undefined : b.kt + d;
  c.parent = parent;
  c.slot = slot;
  c.slots = ss.length ? new Array<Slot>(ss.length) : NO_SLOTS;
  c.value = n.value;
  c.dataType = n.dataType;
  c.modifier = n.modifier;
  c.tail = n.tail;
  c.keyword = n.keyword;
  c.brackets = n.brackets;
  c.src = n.src;
  c.rowKey = n.rowKey;
  c.errored = n.errored;
  for (let i = 0; i < ss.length; i++) {
    const o = ss[i];
    const ks = o.nodes;
    const sl: Slot = {
      name: o.name,
      kind: o.kind,
      owner: c,
      nodes: new Array<BNode>(ks.length),
      glue: o.glue,
      words: o.words,
      among: o.among,
      pieces: o.pieces,
      tight: o.tight,
    };
    c.slots[i] = sl;
    for (let j = 0; j < ks.length; j++)
      sl.nodes[j] = cloneTree(ks[j], c, sl, start);
  }
  return c;
}
/** the slots of a leaf (shared: a leaf has none, and nothing adds one) */
const NO_SLOTS: Slot[] = Object.freeze([]) as unknown as Slot[];

export function lezerLanguage(given: Parser, table: BlockTable): LezerLanguage {
  const parser = withoutSkippedRules(given);
  let innerKeep: ((c: InnerCand) => BNode | null) | null = null;
  /** the level of the block being built (a top-level block is 1); only kept while an `inner` keeper is given */
  let level = 0;
  /** set by `fromTree` while it collects the top-level children */
  let topSkip: ((from: number, to: number) => BNode | null) | null = null;
  /** a child block: an anchor the editor takes from the old tree, else built */
  const childOf = (cd: Cand, text: string, offset: number): BNode =>
    (cd.win &&
      innerKeep?.({
        from: cd.node.from,
        to: cd.node.to,
        key: cd.key,
        win: cd.win,
        level: level + 1,
      })) ||
    build(cd, text, offset);
  const keyOf = (n: SyntaxNode, text: string): string =>
    table.kindOf?.(n, text) || n.name;

  /** `c` with the range of its block: without the blank space at its ends (`BlockRow.trimEnd`, `trimStart`), with the sign after it (`suffix`) */
  const ranged = (c: SyntaxNode, row: BlockRow, text: string): SyntaxNode => {
    let { from, to } = c;
    if (row.trimStart) while (/\s/.test(text[from] ?? "") && from < to) from++;
    if (row.trimEnd) to = c.from + text.slice(c.from, to).trimEnd().length;
    if (row.suffix) {
      let at = to;
      while (/\s/.test(text[at] ?? "")) at++;
      // (never beyond the node around it: a class inside a `template`, whose `;` ends the template)
      const end = at + row.suffix.length;
      if (text.startsWith(row.suffix, at) && end <= (c.parent?.to ?? end))
        to = end;
    }
    if (row.lastComment) to = commentsAfter(c, text).pop()?.to ?? to;
    return to === c.to && from === c.from
      ? c
      : (Object.create(c, {
          from: { value: from },
          to: { value: to },
        }) as SyntaxNode);
  };

  /** the comments after `c` on its line, where they are those of its last item (`BlockRow.lastComment`) */
  const commentsAfter = (c: SyntaxNode, text: string): SyntaxNode[] => {
    const found: SyntaxNode[] = [];
    let end = c.to;
    for (let k = c.nextSibling; k; k = k.nextSibling) {
      if (table.nodes[keyOf(k, text)]?.kind !== "comment") break;
      if (!/^[ \t]*$/.test(text.slice(end, k.from))) break;
      found.push(k);
      end = k.to;
    }
    if (!found.length) return found;
    const line = text.lastIndexOf("\n", c.to - 1) + 1;
    if (line <= c.from) return [];
    const parts: Cand[] = [];
    collect(c, [], parts, text);
    const last = parts.filter((cd) => !isComment(cd)).pop();
    // (nothing before it on its line but the sign of the list)
    return last &&
      last.node.from >= line &&
      /^[\s,<>]*$/.test(text.slice(line, last.node.from))
      ? found
      : [];
  };

  /** an old block for a top-level node at [from, to), if the editor hands one back (see `fromTree`'s `skip`) */
  const skipped = (top: boolean, from: number, to: number): BNode | null =>
    top && topSkip ? topSkip(from, to) : null;

  /** what the children of `n` give the blocks around it: the blocks they are, or those inside the ones that are none */
  function collect(
    n: SyntaxNode,
    path: string[],
    out: Cand[],
    text: string,
    top = false
  ): void {
    const words = table.textRuns ? textRun(table.textRuns) : null;
    const endWords = (): void => {
      const cd = words?.end(path, top);
      if (cd) out.push(cd);
    };
    // where a block that took the sign or the comments after it ends (`BlockRow.suffix`, `lastComment`): they are not the parent's then
    let claimed = -1;
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.to <= claimed || words?.takes(c, text)) continue;
      endWords();
      if (isDamage(table, c, text)) {
        out.push({ node: c, key: "@error", path });
        continue;
      }
      // (the range of a block may not be its node's: the row is looked up first)
      const key = keyOf(c, text);
      const row = table.nodes[key];
      const node =
        row?.trimEnd || row?.trimStart || row?.suffix || row?.lastComment
          ? ranged(c, row, text)
          : c;
      if (node.to > c.to) claimed = node.to;
      const signed = table.signs?.[c.name];
      const begun = signed ? begunBy(c, signed, text) : null;
      const pre = begun ? null : skipped(top, node.from, node.to);
      if (pre) out.push({ node: c, key: "@pre", path, pre });
      else if (begun) c = begunCands(begun, signed!, path, out, text, top);
      else if (signed) c = signCands(c, signed, path, out, text);
      else if (row) c = rowCands(c, node, key, path, out, text, top);
      else innerCands(c, path, out, text);
    }
    endWords();
  }

  /** a run of text nodes (`table.textRuns`): one leaf from its first character that is not blank to its last */
  function textRun({ names, row }: NonNullable<BlockTable["textRuns"]>) {
    let from = -1;
    let to = -1;
    return {
      /** is `c` part of the run? */
      takes(c: SyntaxNode, text: string): boolean {
        if (!names.includes(c.name)) return false;
        const s = text.slice(c.from, c.to);
        const lead = s.length - s.trimStart().length;
        if (lead < s.length) {
          if (from < 0) from = c.from + lead;
          to = c.from + s.trimEnd().length;
        }
        return true;
      },
      /** the run is over: its block, if it has one */
      end(path: string[], top: boolean): Cand | null {
        if (from < 0) return null;
        const node = { from, to, name: row } as unknown as SyntaxNode;
        const pre = skipped(top, from, to);
        from = -1;
        return pre
          ? { node, key: "@pre", path, pre }
          : { node, key: row, path: [...path, row] };
      },
    };
  }

  /** the candidates of `c`, a node with the row `key` (`node`: the same with the range of its block); returns the last sibling that is part of it */
  function rowCands(
    c: SyntaxNode,
    node: SyntaxNode,
    key: string,
    path: string[],
    out: Cand[],
    text: string,
    top: boolean
  ): SyntaxNode {
    const row = table.nodes[key];
    const next = c.nextSibling;
    if (row.split) splitCands(c, row.split.rest, path, out, text);
    else if (row.through && next?.name === row.through) {
      const members: Cand[] = [];
      collect(c, [], members, text);
      const through = { from: c.from, to: next.to, name: "Through" };
      out.push({
        node: through as unknown as SyntaxNode,
        key,
        path: [...path, key],
        members,
      });
      return next;
    } else if (!row.topLevelOnly || top) {
      out.push({ node, key, path: [...path, c.name, key] });
      if (row.leaf && !top)
        for (const k of commentsAtEnd(c, text))
          rowCands(k, k, keyOf(k, text), path, out, text, top);
    }
    // a comment inside a block: a candidate that no slot numbers or takes; build1 files it into a list
    else if (row.kind === "comment")
      out.push({ node: c, key, path: [...path, c.name, key] });
    return c;
  }

  /** the node of row `key` that `sign` is the start of, and the comments between the two; null: another node is after it */
  function begunBy(sign: SyntaxNode, key: string, text: string): Begun | null {
    const comments: SyntaxNode[] = [];
    let node = sign.nextSibling;
    while (node && table.nodes[keyOf(node, text)]?.kind === "comment") {
      comments.push(node);
      node = node.nextSibling;
    }
    return node && !node.type.isError && keyOf(node, text) === key
      ? { sign, node, comments }
      : null;
  }

  /** the block of `node` from its `sign` on; returns the last sibling that is part of it */
  function begunCands(
    { sign, node, comments }: Begun,
    key: string,
    path: string[],
    out: Cand[],
    text: string,
    top: boolean
  ): SyntaxNode {
    // (nothing after the sign: the comments on the lines below it are not in it)
    const isEmpty = node.from === node.to;
    const { from } = sign;
    const { to } = isEmpty ? sign : node;
    const pre = skipped(top, from, to);
    const members: Cand[] = [];
    if (pre) out.push({ node: sign, key: "@pre", path, pre });
    else
      out.push({
        node: { from, to, name: "Signed" } as unknown as SyntaxNode,
        key,
        path: [...path, key],
        members,
      });
    if (isEmpty || !pre)
      for (const k of comments)
        rowCands(
          k,
          k,
          keyOf(k, text),
          path,
          isEmpty ? out : members,
          text,
          top
        );
    if (!isEmpty && !pre) collect(node, [], members, text);
    return node;
  }

  /** the block of a sign and what is right after it (`BlockTable.signs`), if there is one there; returns the last sibling that is part of it */
  function signCands(
    sign: SyntaxNode,
    key: string,
    path: string[],
    out: Cand[],
    text: string
  ): SyntaxNode {
    const next = sign.nextSibling;
    if (!next || isDamage(table, next, text)) return sign;
    const members: Cand[] = [];
    const nextKey = keyOf(next, text);
    if (table.nodes[nextKey])
      rowCands(next, next, nextKey, [], members, text, false);
    else innerCands(next, [], members, text);
    const [block, ...more] = members;
    if (!block || isComment(block) || !more.every(isComment)) return sign;
    const to = more.length
      ? block.node.from + bareText(block.node, text).length
      : next.to;
    const node = { from: sign.from, to, name: "Signed" };
    out.push({
      node: node as unknown as SyntaxNode,
      key,
      path: [...path, key],
      members: [block],
    });
    out.push(...more);
    return next;
  }

  /** the candidates in `c`, a node that is no block itself */
  function innerCands(
    c: SyntaxNode,
    path: string[],
    out: Cand[],
    text: string
  ): void {
    if (table.opaque?.includes(c.name))
      out.push({ node: c, key: "@opaque", path });
    else if (c.firstChild) {
      const within = [...path, c.name];
      const pr = table.pairs?.[c.name];
      const run = table.runs?.[c.name];
      if (pr) pairCands(c, pr, within, out, text);
      else if (run) runCands(c, run, within, out, text);
      else collect(c, within, out, text);
    }
  }

  /** the candidates of a node whose comma items `name = value` (and `name: type`) are blocks of their own (see `BlockTable.pairs`) */
  function pairCands(
    n: SyntaxNode,
    pr: { op: string; row: string; typed?: string },
    path: string[],
    out: Cand[],
    text: string
  ): void {
    const sub: Cand[] = [];
    collect(n, path, sub, text);
    const commas: number[] = [];
    const ops: number[] = [];
    const types: number[] = [];
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.name === ",") commas.push(c.from);
      else if (c.name === pr.op) ops.push(c.from);
      else if (c.name === "TypeDef") types.push(c.from);
    }
    const itemOf = (pos: number): number =>
      commas.filter((k) => k <= pos).length;
    const isCom = (cd: Cand): boolean =>
      table.nodes[cd.key]?.kind === "comment";
    /** a parse error, or a comment that is not between the parts of a pair: an item of the list by itself */
    const apart = (cd: Cand): boolean => cd.key === "@error" || isCom(cd);
    /** the block of item `it`, its parts tagged for the slots; null: a lone `name =` with no value, or a stray part, is no pair */
    const pairOf = (it: number): Cand | null => {
      const op = ops.find((o) => itemOf(o) === it);
      const members = sub
        .filter((k) => !apart(k) && itemOf(k.node.from) === it)
        .map((k) => ({
          ...k,
          path: [
            ...k.path,
            op !== undefined && k.node.from > op
              ? "PairValue"
              : k.path.includes("TypeDef")
                ? "PairType"
                : "PairName",
          ],
        }));
      const has = (part: string): boolean =>
        members.some((k) => k.path.includes(part));
      const key = op === undefined ? pr.typed : pr.row;
      if (
        !key ||
        !has("PairName") ||
        !has(op === undefined ? "PairType" : "PairValue")
      )
        return null;
      const { from } = members[0].node;
      const { to } = members[members.length - 1].node;
      return {
        node: {
          from,
          to,
          name: "Pair",
        } as unknown as SyntaxNode,
        key,
        path: [...path, "Pair"],
        // (a comment between its parts is the pair's: beside it in the list, its text would be in two blocks. Soak seed 50005899: `f(a=# c`
        // and `1)` on the next line)
        members: [
          ...members,
          ...sub.filter(
            ({ node }, i) => isCom(sub[i]) && from <= node.from && node.to <= to
          ),
        ].sort((a, b) => a.node.from - b.node.from),
      };
    };
    const pairs = new Map(
      [...ops, ...types].map(itemOf).map((it) => [it, pairOf(it)])
    );
    for (const cd of sub) {
      const pair = pairs.get(itemOf(cd.node.from));
      if (!pair || (apart(cd) && !pair.members!.includes(cd))) out.push(cd);
      // (the other parts are in the block that goes in at the first)
      else if (cd.node === pair.members![0].node) out.push(pair);
    }
  }

  /** the candidates of a node whose runs of children are blocks of their own (see `BlockTable.runs`) */
  function runCands(
    n: SyntaxNode,
    run: { end: string; row: string },
    path: string[],
    out: Cand[],
    text: string
  ): void {
    const sub: Cand[] = [];
    collect(n, [], sub, text);
    const ends: SyntaxNode[] = [];
    for (let c = n.firstChild; c; c = c.nextSibling)
      if (c.name === run.end) ends.push(c);
    let i = 0;
    for (const end of ends) {
      const members: Cand[] = [];
      for (; i < sub.length && sub[i].node.from < end.to; i++)
        if (!members.length && table.nodes[sub[i].key]?.kind === "comment")
          out.push({ ...sub[i], path: [...path, ...sub[i].path] });
        else members.push(sub[i]);
      // (an `end` child that is looked through, with nothing in it, still ends the run)
      const from = members.length ? members[0].node.from : end.from;
      out.push({
        node: { from, to: end.to, name: "Run" } as unknown as SyntaxNode,
        key: run.row,
        path: [...path, "Run"],
        members,
      });
    }
    // (what follows the last run: half-typed, as it is)
    for (; i < sub.length; i++)
      out.push({ ...sub[i], path: [...path, ...sub[i].path] });
  }

  /** a node of a row with `split`: its first child goes to the parent, the others make one block (see `BlockRow.split`) */
  function splitCands(
    n: SyntaxNode,
    restRow: string,
    path: string[],
    out: Cand[],
    text: string
  ): void {
    const sub: Cand[] = [];
    collect(n, [], sub, text);
    const isCom = (cd: Cand): boolean =>
      table.nodes[cd.key]?.kind === "comment";
    const head = sub.find((cd) => !isCom(cd));
    if (!head) return;
    out.push({ ...head, path: [...path, "SplitHead", ...head.path] });
    const members = sub.filter(
      (cd) => cd !== head && cd.node.from >= head.node.to
    );
    const from = members.length ? members[0].node.from : head.node.to;
    const to = members.length
      ? members[members.length - 1].node.to
      : head.node.to;
    out.push({
      node: { from, to, name: "Split" } as unknown as SyntaxNode,
      key: restRow,
      path: [...path, "SplitRest"],
      members,
    });
  }

  /** the candidates of a node that is a flat run of tokens: one leaf per chunk between delimiters (see `BlockRow.chunks`), and its comments and errors */
  function chunkCands(
    n: SyntaxNode,
    ch: NonNullable<BlockRow["chunks"]>,
    out: Cand[],
    text: string
  ): void {
    let from = -1;
    let to = -1;
    let prev = "";
    let startPrev = "";
    const flush = (): void => {
      if (from >= 0)
        out.push({
          node: {
            from,
            to,
            name: "Chunk",
            prev: startPrev,
          } as unknown as SyntaxNode,
          key: ch.row,
          path: ["Chunk", ch.row],
        });
      from = -1;
    };
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.type.isError) {
        flush();
        out.push({ node: c, key: "@error", path: [] });
      } else if (ch.delims.includes(c.name)) {
        flush();
        prev = c.name;
      } else if (table.nodes[keyOf(c, text)]?.kind === "comment") {
        flush();
        out.push({ node: c, key: keyOf(c, text), path: [c.name] });
      } else {
        if (from < 0) {
          from = c.from;
          startPrev = prev;
        }
        to = c.to;
      }
    }
    flush();
  }

  /**
   * The comments that end a leaf, in the order of the text. Lezer puts one that touches a word INSIDE its token (`x/* c *\/` is one
   * VariableName), and its incremental parse one that follows a statement without a `;` (`x` + a line break + `/* c *\/`).
   */
  function commentsAtEnd(c: SyntaxNode, text: string): SyntaxNode[] {
    const found: SyntaxNode[] = [];
    let end = c.to;
    for (
      let k = c.firstChild && c.lastChild;
      k &&
      table.nodes[keyOf(k, text)]?.kind === "comment" &&
      // (not one with more of the node after it: the `/* a *\/` of a Rust `/* /* a *\/ *\/`)
      !text.slice(k.to, end).trim();
      k = k.prevSibling
    ) {
      end = k.from;
      found.unshift(k);
    }
    return found;
  }

  /** the text of a leaf, which does not hold the comments that end it */
  function bareText(c: SyntaxNode, text: string): string {
    const [first] = commentsAtEnd(c, text);
    return first
      ? text.slice(c.from, first.from).trimEnd()
      : text.slice(c.from, c.to);
  }

  function leaf(
    kind: string,
    c: SyntaxNode,
    text: string,
    offset: number,
    extra: Partial<BNode> = {}
  ): BNode {
    const src = bareText(c, text);
    const end = c.from + src.length;
    const b = makeNode(kind, [], {
      from: c.from + offset,
      to: end + offset,
      value: src.trim(),
      ...extra,
    });
    b.src = src;
    return b;
  }

  function build(c: Cand, text: string, offset: number): BNode {
    level++;
    let b: BNode;
    try {
      b = build1(c, text, offset);
    } finally {
      level--;
    }
    b.rowKey = c.key;
    if (
      b.kind === "error" ||
      b.slots.some((s) => s.nodes.some((k) => k.errored))
    )
      b.errored = true;
    return b;
  }
  function build1(c: Cand, text: string, offset: number): BNode {
    if (c.key === "@error") return leaf("error", c.node, text, offset);
    if (c.key === "@opaque") return leaf("unknown", c.node, text, offset);
    const row = table.nodes[c.key];
    const n = c.node;
    if (row.leaf)
      return leaf(
        row.kind,
        n,
        text,
        offset,
        row.dataType ? { dataType: row.dataType } : {}
      );
    const b = blockOf(row, headOf(row, n, text, offset));
    b.src = text.slice(n.from, n.to);
    const parts = partsOf(c, row, text);
    const blocks = parts.filter((cd) => !isComment(cd));
    const g = row.groups;
    const { rest, groups } = g
      ? groupsOf(g, n, blocks)
      : { rest: blocks, groups: [] };
    fill(b, row, rest, n, text, offset);
    const grouped: BNode[] = [];
    /** the grouped blocks that were made here (not a block that is alone in its group and stands for it) */
    const made: BNode[] = [];
    if (g) {
      const slot = b.slots.find((q) => q.name === g.slot) as Slot;
      for (const group of groups)
        grouped.push(
          adopt(b, slot, groupBlock(g, group, n, text, offset, made))
        );
      slot.nodes.push(...grouped);
    }
    for (const cd of parts) {
      if (!isComment(cd)) continue;
      // (a comment inside a group is the group's: beside it in the list, its text would be in two blocks, and a move of the group wrote it
      // twice, and a removal left the commas. Soak seed 474101: `w, x /* c */ y, z` in CSS)
      const { from, to } = cd.node;
      const around = grouped.find(
        (k) => k.from <= from + offset && k.to >= to + offset
      );
      if (around)
        fileComment(around, table.nodes[around.rowKey ?? ""], cd, text, offset);
      else fileComment(b, row, cd, text, offset);
    }
    for (const k of made) ownWords(k, table.nodes[k.rowKey!], parts, offset);
    ownWords(b, row, parts, offset);
    blanks(b, row);
    return b;
  }

  /** the words and signs of its own text that a block of the row shows, and those that it does not */
  const showing = new Map<BlockRow, { signs: RegExp; quiet: Set<string> }>();
  function showingOf(row: BlockRow): { signs: RegExp; quiet: Set<string> } {
    let s = showing.get(row);
    if (!s) {
      const signs = [...(row.shows ?? [])]
        .sort((x, y) => y.length - x.length)
        .map((t) => t.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
      const all = table.quiet === true ? [] : table.quiet;
      const quiet = [...(all ?? []), ...(row.quiet ?? [])];
      s = {
        signs: new RegExp([WORD, ...signs].join("|"), "gu"),
        quiet: new Set(quiet.map((t) => t.toUpperCase())),
      };
      showing.set(row, s);
    }
    return s;
  }

  /** the glue of the slots of `b` is the sign that is there (`or`); returns the words and signs that the block draws of itself */
  function drawnWords(b: BNode, row: BlockRow): string {
    let drawn = b.modifier ?? "";
    for (const s of b.slots) {
      if (!s.glue || (s.kind === "list" && !s.nodes.length)) continue;
      const or = row.slots!.find((q) => q.name === s.name)!.or;
      if (or && s.nodes.length) {
        const before = b.src!.slice(0, s.nodes[0].from - b.from).trimEnd();
        s.glue = [...or, s.glue].find((sign) => before.endsWith(sign));
      }
      drawn += ` ${s.glue ?? ""}`;
    }
    return drawn;
  }

  /** the `parts` in the text of `b` that are in none of `inside` (its blocks and its keyword): `left`, or a comment */
  function unfiled(
    b: BNode,
    inside: readonly { from: number; to: number }[],
    parts: readonly Cand[],
    offset: number
  ): { from: number; to: number; left: boolean; error: boolean }[] {
    const kids = inside.slice().sort((x, y) => x.from - y.from);
    const out: ReturnType<typeof unfiled> = [];
    let k = 0;
    for (const cd of parts) {
      const from = cd.node.from + offset;
      const to = cd.node.to + offset;
      if (from < b.from || to > b.to) continue;
      // (nearly every part is a block, and both are in the order of the text: all of them are looked through only for one that is none)
      while (k < kids.length - 1 && kids[k].to < to) k++;
      const holds = (kid: { from: number; to: number }): boolean =>
        kid.from <= from && kid.to >= to;
      if ((kids[k] && holds(kids[k])) || kids.some(holds)) continue;
      const error = cd.key === "@error";
      out.push({ from, to, left: !isComment(cd), error });
    }
    return out;
  }

  /**
   * What is in the text of `b` and in none of its blocks, and that nothing draws (`BlockRow.quiet`, `shows`), is drawn where it is: before
   * the keyword, before the block that comes next, or at the end. Of the `parts` that the parser found there, those that no slot took are
   * drawn as their whole text.
   */
  function ownWords(
    b: BNode,
    row: BlockRow,
    parts: readonly Cand[],
    offset: number
  ): void {
    if (b.slots.some((s) => s.pieces)) return; // (all of its text is drawn)
    let drawn = drawnWords(b, row);
    if (table.quiet === true) return;
    const src = b.src!;
    const start = b.from;
    /** what is in the text of `b`, in its order: its blocks, comments, the keyword, and the parts that no slot took (`left`) */
    const inside: {
      from: number;
      to: number;
      slot?: Slot | null;
      left?: boolean;
      error?: boolean;
    }[] = b.slots.flatMap((s) => s.nodes);
    let head: { from: number; to: number } | null = null;
    if (b.keyword && b.keywordTo) {
      const from = b.keywordTo - b.keyword.length;
      const there = src.slice(Math.max(0, from - start), b.keywordTo - start);
      if (there.toUpperCase() === b.keyword.toUpperCase())
        inside.push((head = { from, to: b.keywordTo }));
      else drawn += ` ${b.keyword}`;
    }
    inside.push(...unfiled(b, inside, parts, offset));
    inside.sort((x, y) => x.from - y.from);
    const { signs, quiet } = showingOf(row);
    let have: string[] | null = null; // (what is drawn already: read only where there is a word at all)
    /** is `word` drawn already? It counts once */
    const seen = (word: string): boolean => {
      have ??= (drawn.toUpperCase().match(signs) as string[] | null) ?? [];
      const at = have.indexOf(word.toUpperCase());
      if (at >= 0) have.splice(at, 1);
      return at >= 0;
    };
    /** `text`, which ends at `end` in the source, is drawn before the block at `i`, or after the last */
    const show = (text: string, end: number, i: number): void => {
      const add = (had?: string): string => (had ? `${had} ${text}` : text);
      if (head && head.from >= start + end) {
        b.modifier = add(b.modifier);
        return;
      }
      const isKid = (n: { slot?: Slot | null }): n is BNode =>
        n.slot?.owner === b;
      let before = i - 1;
      while (before >= 0 && !isKid(inside[before])) before--;
      const last = inside[before] as BNode | undefined;
      // (the `...` of `f(a...)`, the `/` of `def f(a, /)`: in the brackets of the list)
      if (last?.slot?.kind === "list" && /^\s*[)\]}>]/.test(src.slice(end))) {
        const between = src.slice(last.to - start, end);
        if (!/[)\]}]/.test(between)) {
          const { nodes } = last.slot;
          const among = (last.slot.among ??= []);
          const at = nodes.indexOf(last) + 1;
          among[at] = add(among[at]);
          return;
        }
      }
      let after = i;
      while (after < inside.length && !isKid(inside[after])) after++;
      const next = inside[after] as BNode | undefined;
      const slot = next?.slot;
      const index = slot ? slot.nodes.indexOf(next!) : 0;
      if (!slot) b.tail = add(b.tail);
      else if (index) (slot.among ??= [])[index] = add(slot.among[index]);
      else slot.words = add(slot.words);
    };
    let at = 0;
    for (let i = 0; i <= inside.length; i++) {
      const next = inside[i];
      const gap = src.slice(at, next ? next.from - start : undefined);
      if (/[^\s(){}[\],;]/.test(gap)) {
        let shown = "";
        let end = -1;
        for (const m of gap.matchAll(signs)) {
          if (quiet.has(m[0].toUpperCase()) || seen(m[0])) continue;
          shown += (shown && m.index > end ? " " : "") + m[0];
          end = m.index + m[0].length;
        }
        if (shown) show(shown, at + end, i);
      }
      if (!next) break;
      const to = next.to - start;
      if (next.left && to > at) {
        const text = src.slice(next.from - start, to).trim();
        // (an `end` that does not parse is not the one that the shape says)
        const hush = !next.error && quiet.has(text.toUpperCase());
        if (text && !hush && !seen(text))
          // (a word of its own can be in another: `a` in `catch`)
          if (/^[\p{L}\p{N}_]+$/u.test(text) || !drawn.includes(text))
            show(text, to, i + 1);
      }
      at = Math.max(at, to);
    }
  }

  const isComment = (cd: Cand): boolean =>
    table.nodes[cd.key]?.kind === "comment";

  /** `child` is in `slot` of `b` now (its caller puts it in the list) */
  function adopt(b: BNode, slot: Slot, child: BNode): BNode {
    child.parent = b;
    child.slot = slot;
    return child;
  }

  /** what the block of `c` holds, its comments too, in the order of the text */
  function partsOf(c: Cand, row: BlockRow, text: string): Cand[] {
    const n = c.node;
    const parts: Cand[] = [];
    const pairs = table.pairs?.[n.name];
    if (c.members) parts.push(...c.members);
    else if (pairs) pairCands(n, pairs, [], parts, text);
    else if (row.chunks) chunkCands(n, row.chunks, parts, text);
    else collect(n, [], parts, text);
    if (row.lastComment)
      for (let k = n.nextSibling; k && k.to <= n.to; k = k.nextSibling) {
        const cd = { node: k, key: keyOf(k, text), path: [k.name] };
        if (isComment(cd)) parts.push(cd);
      }
    if (innerKeep)
      parts.forEach(
        (cd, i) =>
          (cd.win = [
            parts[i - 1]?.node.from ?? n.from,
            parts[i + 1]?.node.to ?? n.to,
          ])
      );
    return parts;
  }

  /** the block of a group of the parts of `n`: from its token, or its first part, to its last part */
  function groupBlock(
    g: Groups,
    group: Group,
    n: SyntaxNode,
    text: string,
    offset: number,
    made: BNode[]
  ): BNode {
    const { tok, members } = group;
    const only = members.length === 1 ? members[0] : null;
    const last = members[members.length - 1]?.node ?? tok;
    const { from, to } = tok
      ? { from: tok.from, to: last.to }
      : groupRange((g.within && n.getChild(g.within)) || n, group);
    const alone =
      only && (Array.isArray(g.bare) ? g.bare.includes(only.key) : g.bare);
    if (alone && only.node.from === from && only.node.to === to)
      return childOf(only, text, offset);
    const row = table.nodes[g.row];
    const b = blockOf(row, { from: from + offset, to: to + offset });
    if (tok) {
      b.keyword = text.slice(tok.from, tok.to);
      b.keywordTo = tok.to + offset;
    }
    b.src = text.slice(from, to);
    b.rowKey = g.row;
    level++; // (a group is a block of its own between the node and its members)
    fill(b, row, members, n, text, offset);
    level--;
    blanks(b, row);
    if (b.slots.some((q) => q.nodes.some((k) => k.errored))) b.errored = true;
    made.push(b);
    return b;
  }

  /** the list of `b` whose first block a comment at [from, to] is before, with the list's sign right before the comment (`x = /* c *\/ 1`) */
  function listOfSign(
    b: BNode,
    row: BlockRow,
    from: number,
    to: number,
    before: string
  ): Slot | null {
    const next = b.slots
      .filter((s) => s.nodes.length && s.nodes[0].from >= to)
      .sort((x, y) => x.nodes[0].from - y.nodes[0].from)[0];
    if (next?.kind !== "list" || !next.glue) return null;
    if (b.slots.some((s) => s.nodes.some((k) => k.from < to && k.to > from)))
      return null;
    if (row.slots?.some((q) => q.name === next.name && q.noComments))
      return null;
    return endsInSign(before, next.glue) ? next : null;
  }

  /**
   * the list of `b` that a comment at [from, to] is in or nearest to; null: no list takes it (one with a sign only between its blocks, and
   * between the sign and the first of them). `before`: the text of the block up to the comment
   */
  function listForComment(
    b: BNode,
    row: BlockRow,
    from: number,
    to: number,
    before: string
  ): Slot | null {
    const signed = listOfSign(b, row, from, to, before);
    if (signed) return signed;
    let nearest: Slot | null = null;
    let best = Infinity;
    for (const s of b.slots) {
      if (s.kind !== "list") continue;
      const last = s.nodes[s.nodes.length - 1];
      if (s.glue && !(last && s.nodes[0].to <= from && to <= last.from))
        continue;
      if (row.slots?.some((q) => q.name === s.name && q.noComments)) continue;
      // (an empty list only where statements go, and only when no other list is there)
      let away = table.statementSlots?.includes(s.name) ? 1e9 : Infinity;
      if (s.nodes.length)
        away = Math.max(
          s.nodes[0].from - to,
          from - s.nodes[s.nodes.length - 1].to,
          0
        );
      if (away < best) {
        best = away;
        nearest = s;
      }
    }
    return nearest;
  }

  /** a comment inside the block goes into one of its lists, at its place in the text */
  function fileComment(
    b: BNode,
    row: BlockRow,
    cd: Cand,
    text: string,
    offset: number
  ): void {
    const { from, to } = cd.node;
    const before = text.slice(b.from - offset, from);
    const list = listForComment(b, row, from + offset, to + offset, before);
    if (!list) return;
    const child = adopt(b, list, childOf(cd, text, offset));
    const at = list.nodes.findIndex((k) => k.from > child.from);
    list.nodes.splice(at < 0 ? list.nodes.length : at, 0, child);
  }

  /** the candidates go into the slots of `b` (a block of `row`) that take them */
  function fill(
    b: BNode,
    row: BlockRow,
    cands: Cand[],
    n: SyntaxNode,
    text: string,
    offset: number
  ): void {
    const seen: Record<string, number> = {};
    const taken: [Cand, number][] = cands.map((cd, i) => {
      const slotIx = pick(row, cd, i, seen, n);
      return [cd, slotIx];
    });
    taken.forEach(([cd, si]) => {
      if (si < 0) return;
      const slot = b.slots[si];
      if (slot.kind === "one" && slot.nodes.length) return; // a second one: left out
      slot.nodes.push(adopt(b, slot, childOf(cd, text, offset)));
    });
  }

  /** a "one" slot that nothing filled gets a zero-width blank where the missing node would go */
  function blanks(b: BNode, row: BlockRow): void {
    b.slots.forEach((s, si) => {
      if (s.kind === "one" && !s.nodes.length) {
        // where the missing node would go: after what the earlier slots hold, else after the keyword or the opening bracket
        let at = b.keywordTo ?? b.from + (row.brackets ? 1 : 0);
        for (let k = 0; k < si; k++)
          for (const c of b.slots[k].nodes)
            if (c.kind !== "blank") at = Math.max(at, c.to);
        // (after the sign of the slot, where that is written with nothing after it: YAML's `a:`)
        const { from, src = "" } = b;
        const rest = src.slice(at - from).trimStart();
        if (s.glue && rest.startsWith(s.glue))
          at = from + src.length - rest.length + s.glue.length;
        const blank = makeNode("blank", [], {
          value: table.blank ?? DEFAULT_BLANK,
          from: at,
          to: at,
        });
        blank.parent = b;
        blank.slot = s;
        s.nodes.push(blank);
      }
    });
  }

  /**
   * index of the slot taking candidate `cd` (the i-th), or -1. Takes that name a TYPE are tried before
   * positional ones (`#n`, `@before:Tok`, `@after:Tok`), so that `Body` is not mistaken for "whatever follows `in`".
   */
  function pick(
    row: BlockRow,
    cd: Cand,
    i: number,
    seen: Record<string, number>,
    n: SyntaxNode
  ): number {
    const slots = row.slots ?? [];
    const occ: Record<string, number> = {};
    for (const p of new Set(cd.path)) occ[p] = seen[p] = (seen[p] ?? -1) + 1;
    const matches = (t: string): boolean => {
      if (t.startsWith("@prev:"))
        return (cd.node as unknown as { prev?: string }).prev === t.slice(6);
      if (t.startsWith("@")) {
        const [kind, tok] = t.slice(1).split(":");
        const at = n.getChild(tok);
        return (
          !!at &&
          (kind === "before" ? cd.node.to <= at.from : cd.node.from >= at.to)
        );
      }
      const [ty, nth] = t.split("#");
      return nth === undefined
        ? cd.path.includes(ty)
        : ty === ""
          ? i === +nth
          : occ[ty] === +nth;
    };
    let star = -1;
    for (const pass of [0, 1]) {
      for (let s = 0; s < slots.length; s++) {
        const take = slots[s].take;
        if (take === "*") {
          star = s;
          continue;
        }
        for (const t of take) {
          const typed =
            !t.startsWith("@") && !t.startsWith("#") && !/^[^#]+#/.test(t)
              ? true
              : false;
          if ((pass === 0) === typed && matches(t)) return s;
        }
      }
    }
    return star;
  }

  const lang: LezerLanguage = {
    table,
    parse(text, offset = 0) {
      const top = parser.parse(text).topNode;
      const out: Cand[] = [];
      collect(top, [], out, text, true);
      return out.map((c) => build(c, text, offset));
    },
    fromTree(tree, text, keep, enter, inner, skip) {
      const out: Cand[] = [];
      topSkip = skip ?? null;
      try {
        collect(tree.topNode, [], out, text, true);
      } finally {
        topSkip = null;
      }
      try {
        level = 0;
        return out.map((c) => {
          if (c.pre) return c.pre;
          const kept = keep?.(c.node.from, c.node.to, c.key);
          if (kept) return kept;
          enter?.(c.node.from, c.node.to, c.key);
          innerKeep = inner ?? null;
          return build(c, text, 0);
        });
      } finally {
        innerKeep = null;
      }
    },
    print(node) {
      const s = node.src;
      if (s !== undefined) return s;
      if (node.value !== undefined) return node.value;
      throw new Error(
        "print of a node that was never parsed needs a template (not in the table)"
      );
    },
    comments(text) {
      const found: [number, number][] = [];
      parser.parse(text).iterate({
        enter(n) {
          if (table.nodes[n.name]?.kind === "comment")
            found.push([n.from, n.to]);
        },
      });
      return found;
    },
    blank: () => makeNode("blank", [], { value: table.blank ?? DEFAULT_BLANK }),
    describe: (node) => describeNode(table, node),
  };
  return lang;
}
