/*
 * EXPERIMENT. ONE adapter from any Lezer parser to the block tree, driven by a
 * table (see doc/experiments/cm6-direct-tree.md, "Second idea"). Nothing here
 * knows a language. A Lezer node type that is in the table is a block; one that
 * is not is looked through (its children go to the parent's slots) unless it is
 * a leaf, which is punctuation or a keyword and is dropped (the table's
 * `keyword` says what is drawn at the head).
 */
import { messagesOf, type Messages } from "../feedback/messages";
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
    /** text put before a node written into this slot when it was missing (`" = "`) */ before?: string;
    /** no comment can be written between this list's items (the attributes of a tag), so none is filed here */ noComments?: boolean;
    /** a list that cannot be empty (a CSS rule's selectors): deleting all of it leaves the blank */ required?: boolean;
    /** the text left here when what has to be there is deleted, where the table's `blank` is not valid (an XML tag name) */ blank?: string;
  }[];
  leaf?: boolean; // a value: its source text is its value
  /** only a block when it is a direct child of the tree's top (comments: not inside other blocks) */
  topLevelOnly?: boolean;
  dataType?: string;
  keyword?: string; // text drawn at its head
  /** bare tokens of the Lezer node that are drawn as modifier words before the keyword (`async`, `static`, `get`) */
  modifiers?: string[];
  brackets?: boolean; // read "()" or "[]" from its first character
  /** the parser's node ends with the line break after it (a C++ directive): the block ends before the blank space */
  trimEnd?: boolean;
  /** a sign that ends the block although the parser's node stops before it (the `;` after a C++ class): only blank space between */
  suffix?: string;
  /** EXPERIMENTAL (may change after 1.0).
   * Some of the node's blocks make groups, that go into list slot `slot` as nodes of table row `row`:
   *  - `tokens`: each bare token (`elif`, `else`, `except`) starts a group (its keyword is the token) of the
   *    blocks after it, up to the next token;
   *  - `sep`: groups of the blocks between bare `sep` tokens (the `,` of a dict: key and value).
   * Blocks before the first token go to the node's own slots as usual.
   *
   * With `sep`: `within` names a child of the node whose tokens and blocks are the grouped ones (a call's `ArgList`; blocks outside it stay
   * with the node's own slots), `after` a token before which blocks stay with them (the `:` of a CSS declaration), and `bare` puts a group
   * of one block into the slot as that block, with no group around it.
   */
  groups?: {
    slot: string;
    row: string;
    tokens?: string[];
    sep?: string;
    /** chunks that follow one of these tokens (`from`) stay with the node's own slots */ own?: string[];
    within?: string;
    after?: string;
    bare?: boolean;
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
   * The node is NOT a block: it is spread into its parent's candidates (thirteenth round, the head of a Scheme `define`: `(f a b)`).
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
   * OPTIONAL: whether `node` is a parse error although the parser did not mark it as one (an HTML closing tag that closes nothing).
   * A damaged node is drawn as an "error" block, and counts as the parser's own errors do.
   */
  damaged?(node: SyntaxNodeRef): boolean;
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
   * own rule, before the closing bracket of the owner.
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
   * Lezer nodes that are not blocks themselves but hold a comma list of items some of which are written `name [: type] OP value`
   * with no node of their own (Python's `ParamList`: `final=False`, `a: int = 1`). Keyed by the Lezer node name: such an item is ONE
   * block of table row `row` (its parts tagged "PairName", "PairType" (what came from a `TypeDef`), "PairValue" for the slots to take).
   */
  pairs?: Record<string, { op: string; row: string }>;
  /** EXPERIMENTAL (may change after 1.0).
   * Lezer nodes that are not blocks themselves but hold runs of children that the grammar gives no node (the steps of a CSS `@keyframes`:
   * selectors and their braces). Keyed by the Lezer node name: the blocks up to and including a child named `end` are ONE block of table
   * row `row`, from the first of them to the end of that child (comments before the first stay outside).
   */
  runs?: Record<string, { end: string; row: string }>;
  /** how elements of a list are separated, by list-slot name or node kind */
  separators?: Record<string, string>;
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
     * hand back an old node for a block INSIDE it (an "anchor": not built again, used as is), see lezer-view.ts.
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

/** the error a grammar whose top node needs content (HTML's, JSON's) puts in a text with nothing in it, empty or blank */
const nothingThere = (n: SyntaxNode): boolean =>
  n.from === n.to &&
  !n.prevSibling &&
  !n.nextSibling &&
  !!n.parent &&
  !n.parent.parent;

/**
 * Is `n` damage: a parse error of Lezer's, or what the table says is one (`BlockTable.damaged`)? A text with nothing in it has nothing
 * wrong with it.
 */
export const isDamage = (table: BlockTable, n: SyntaxNodeRef): boolean =>
  n.type.isError
    ? !nothingThere(n.node) && !table.harmless?.(n)
    : !!table.damaged?.(n);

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

export function lezerLanguage(
  parser: Parser,
  table: BlockTable
): LezerLanguage {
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

  /** `c` with the range of its block: without the blank space at its end (`BlockRow.trimEnd`), with the sign after it (`suffix`) */
  const ranged = (c: SyntaxNode, row: BlockRow, text: string): SyntaxNode => {
    let to = c.to;
    if (row.trimEnd) to = c.from + text.slice(c.from, to).trimEnd().length;
    if (row.suffix) {
      let at = to;
      while (/\s/.test(text[at] ?? "")) at++;
      // (never beyond the node around it: a class inside a `template`, whose `;` ends the template)
      const end = at + row.suffix.length;
      if (text.startsWith(row.suffix, at) && end <= (c.parent?.to ?? end))
        to = end;
    }
    return to === c.to
      ? c
      : (Object.create(c, { to: { value: to } }) as SyntaxNode);
  };

  function collect(
    n: SyntaxNode,
    path: string[],
    out: Cand[],
    text: string,
    top = false
  ): void {
    // a run of text nodes (`table.textRuns`): from its first character that is not blank to its last
    let runFrom = -1;
    let runTo = -1;
    const flush = (): void => {
      if (runFrom < 0) return;
      const key = (table.textRuns as { row: string }).row;
      const node = {
        from: runFrom,
        to: runTo,
        name: key,
      } as unknown as SyntaxNode;
      const pre = top && topSkip ? topSkip(runFrom, runTo) : null;
      out.push(
        pre
          ? { node, key: "@pre", path, pre }
          : { node, key, path: [...path, key] }
      );
      runFrom = -1;
    };
    // where a block that took the sign after it ends (`BlockRow.suffix`): the sign is no node of its own then
    let claimed = -1;
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.to <= claimed) continue;
      if (table.textRuns?.names.includes(c.name)) {
        const s = text.slice(c.from, c.to);
        const lead = s.length - s.trimStart().length;
        if (lead < s.length) {
          if (runFrom < 0) runFrom = c.from + lead;
          runTo = c.from + s.trimEnd().length;
        }
        continue;
      }
      flush();
      if (isDamage(table, c)) {
        out.push({ node: c, key: "@error", path });
        continue;
      }
      // (the range of a block may not be its node's: the row is looked up first)
      const key = keyOf(c, text);
      const row = table.nodes[key];
      const node = row?.trimEnd || row?.suffix ? ranged(c, row, text) : c;
      if (row?.suffix && node.to > c.to) claimed = node.to;
      if (top && topSkip) {
        const pre = topSkip(node.from, node.to);
        if (pre) {
          out.push({ node: c, key: "@pre", path, pre });
          continue;
        }
      }
      if (row?.split) {
        splitCands(c, row.split.rest, path, out, text);
        continue;
      }
      if (row?.through && c.nextSibling?.name === row.through) {
        const from = c.from;
        const members: Cand[] = [];
        collect(c, [], members, text);
        c = c.nextSibling;
        const node = { from, to: c.to, name: "Through" };
        out.push({
          node: node as unknown as SyntaxNode,
          key,
          path: [...path, key],
          members,
        });
      } else if (row && (!row.topLevelOnly || top))
        out.push({ node, key, path: [...path, c.name, key] });
      else if (row) {
        // a comment inside a block: a candidate that no slot numbers or takes; build1 files it into a list
        if (row.kind === "comment")
          out.push({ node: c, key, path: [...path, c.name, key] });
        continue;
      } else if (table.opaque?.includes(c.name))
        out.push({ node: c, key: "@opaque", path });
      else if (c.firstChild) {
        const pr = table.pairs?.[c.name];
        const run = table.runs?.[c.name];
        if (pr) pairCands(c, pr, [...path, c.name], out, text);
        else if (run) runCands(c, run, [...path, c.name], out, text);
        else collect(c, [...path, c.name], out, text);
      }
    }
    flush();
  }

  /** the candidates of a node whose comma items `name = value` are blocks of their own (see `BlockTable.pairs`) */
  function pairCands(
    n: SyntaxNode,
    pr: { op: string; row: string },
    path: string[],
    out: Cand[],
    text: string
  ): void {
    const sub: Cand[] = [];
    collect(n, path, sub, text);
    const commas: number[] = [];
    const ops: number[] = [];
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.name === ",") commas.push(c.from);
      else if (c.name === pr.op) ops.push(c.from);
    }
    const itemOf = (pos: number): number =>
      commas.filter((k) => k <= pos).length;
    const isCom = (cd: Cand): boolean =>
      table.nodes[cd.key]?.kind === "comment";
    const withOp = new Set(ops.map(itemOf));
    const done = new Set<number>();
    for (const cd of sub) {
      const it = itemOf(cd.node.from);
      if (isCom(cd) || cd.key === "@error" || !withOp.has(it)) {
        out.push(cd);
        continue;
      }
      if (done.has(it)) continue;
      done.add(it);
      const op = ops.find((o) => itemOf(o) === it) as number;
      const members = sub
        .filter(
          (k) => !isCom(k) && k.key !== "@error" && itemOf(k.node.from) === it
        )
        .map((k) => ({
          ...k,
          path: [
            ...k.path,
            k.node.from > op
              ? "PairValue"
              : k.path.includes("TypeDef")
                ? "PairType"
                : "PairName",
          ],
        }));
      // (a lone `name =` with no value, or a stray part: not a pair, its parts stay as they are)
      if (
        members.length < 2 ||
        !members.some((k) => k.path.includes("PairName")) ||
        !members.some((k) => k.path.includes("PairValue"))
      ) {
        out.push(...sub.filter((k) => itemOf(k.node.from) === it));
        continue;
      }
      out.push({
        node: {
          from: members[0].node.from,
          to: members[members.length - 1].node.to,
          name: "Pair",
        } as unknown as SyntaxNode,
        key: pr.row,
        path: [...path, "Pair"],
        members,
      });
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

  function leaf(
    kind: string,
    c: SyntaxNode,
    text: string,
    offset: number,
    extra: Partial<BNode> = {}
  ): BNode {
    // (Lezer's incremental parse can put the comment that follows a statement without a `;` INSIDE the last token of it: `x` + a line
    // break + `/* c */` is then one VariableName that ends after the comment. A leaf does not hold the comments that end it)
    let end = c.to;
    if (c.firstChild) {
      for (
        let k = c.lastChild;
        k &&
        table.nodes[keyOf(k, text)]?.kind === "comment" &&
        // (not one with more of the node after it: the `/* a */` of a Rust `/* /* a */ */`)
        !text.slice(k.to, end).trim();
        k = k.prevSibling
      )
        end = k.from;
      if (end < c.to) end = c.from + text.slice(c.from, end).trimEnd().length;
    }
    const src = text.slice(c.from, end);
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
    const extra: Partial<BNode> = { from: n.from + offset, to: n.to + offset };
    if (row.keyword) {
      // "$first": the node's own first word (`const`, `let`, `var`)
      const kw =
        row.keyword === "$first"
          ? (/^\w+/.exec(text.slice(n.from, n.to)) ?? [row.keyword])[0]
          : row.keyword;
      extra.keyword = kw;
      // (only inside the node: a keyword that may be left out, as the `|` of Pyret's first variant, would be found further down the
      // document, and the block would then depend on text outside it. Soak seed 11629)
      let at = text.slice(n.from, n.to).indexOf(kw);
      // (a language that reads its keywords in any case, SQL: the table's `SELECT` is the source's `select`)
      if (at < 0)
        at = text.slice(n.from, n.to).toUpperCase().indexOf(kw.toUpperCase());
      extra.keywordTo = n.from + (at >= 0 ? at + kw.length : 0) + offset;
    }
    if (row.modifiers) {
      const ms: string[] = [];
      for (let c = n.firstChild; c; c = c.nextSibling)
        if (row.modifiers.includes(c.name)) ms.push(text.slice(c.from, c.to));
      if (ms.length) extra.modifier = ms.join(" ");
    }
    if (row.brackets) extra.brackets = text[n.from] === "[" ? "[]" : "()";
    const b = makeNode(
      row.kind,
      (row.slots ?? []).map((s) => [s.name, s.kind]),
      extra
    );
    (row.slots ?? []).forEach((sp, i) => {
      if (sp.before?.trim()) b.slots[i].glue = sp.before.trim();
      if (sp.pieces) b.slots[i].pieces = true;
      if (sp.tight) b.slots[i].tight = sp.tight;
    });
    b.src = text.slice(n.from, n.to);
    const all: Cand[] = [];
    if (c.members) all.push(...c.members);
    else if (row.chunks) chunkCands(n, row.chunks, all, text);
    else collect(n, [], all, text);
    if (innerKeep)
      all.forEach(
        (cd, i) =>
          (cd.win = [
            all[i - 1]?.node.from ?? n.from,
            all[i + 1]?.node.to ?? n.to,
          ])
      );
    const isComment = (cd: Cand): boolean =>
      table.nodes[cd.key]?.kind === "comment";
    const cands = all.filter((cd) => !isComment(cd));
    // groups (clauses, entries): the blocks that belong to one are taken out of the node's own slots
    let rest = cands;
    const groups: { tok?: SyntaxNode; members: Cand[] }[] = [];
    const g = row.groups;
    if (g) {
      rest = [];
      const toks: SyntaxNode[] = [];
      const inner = g.within ? n.getChild(g.within) : null;
      const after = g.after ? n.getChild(g.after) : null;
      for (let c = (inner ?? n).firstChild; c; c = c.nextSibling)
        if (g.tokens ? g.tokens.includes(c.name) : c.name === g.sep)
          toks.push(c);
      if (g.tokens) for (const t of toks) groups.push({ tok: t, members: [] });
      else groups.push({ members: [] });
      for (const cd of cands) {
        if (g.tokens?.includes(cd.node.name)) continue; // the token itself (a keyword block by the table's kind rule)
        if (
          (inner && (cd.node.from < inner.from || cd.node.to > inner.to)) ||
          (after && cd.node.from < after.from) ||
          g.own?.includes(
            (cd.node as unknown as { prev?: string }).prev ?? "\0"
          )
        ) {
          rest.push(cd);
          continue;
        }
        const before = toks.filter((t) => t.from <= cd.node.from).length;
        if (g.tokens) {
          if (before) groups[before - 1].members.push(cd);
          else rest.push(cd);
        } else {
          while (groups.length <= before) groups.push({ members: [] });
          groups[before].members.push(cd);
        }
      }
    }
    fill(b, row, rest, n, text, offset);
    if (g) {
      const gs = b.slots.find((q) => q.name === g.slot) as Slot;
      const grow = table.nodes[g.row];
      for (const gr of groups) {
        if (!g.tokens && !gr.members.length) continue;
        if (g.bare && gr.members.length === 1) {
          const only = childOf(gr.members[0], text, offset);
          only.parent = b;
          only.slot = gs;
          gs.nodes.push(only);
          continue;
        }
        const first = gr.tok ? gr.tok.from : gr.members[0].node.from;
        const last = gr.members.length
          ? gr.members[gr.members.length - 1].node.to
          : (gr.tok as SyntaxNode).to;
        const gb = makeNode(
          grow.kind,
          (grow.slots ?? []).map(
            (q) => [q.name, q.kind] as [string, "one" | "list"]
          ),
          { from: first + offset, to: last + offset }
        );
        if (gr.tok) {
          gb.keyword = text.slice(gr.tok.from, gr.tok.to);
          gb.keywordTo = gr.tok.to + offset;
        }
        (grow.slots ?? []).forEach((sp, i) => {
          if (sp.before?.trim()) gb.slots[i].glue = sp.before.trim();
        });
        gb.src = text.slice(first, last);
        gb.rowKey = g.row;
        level++; // (a group is a block of its own between the node and its members)
        fill(gb, grow, gr.members, n, text, offset);
        level--;
        blanks(gb, grow);
        if (gb.slots.some((q) => q.nodes.some((k) => k.errored)))
          gb.errored = true;
        gb.parent = b;
        gb.slot = gs;
        gs.nodes.push(gb);
      }
    }
    // comments inside the block: into the list slot they are in or next to (not one with a glue word)
    for (const cd of all.filter(isComment)) {
      let target: Slot | null = null;
      let best = Infinity;
      for (const s of b.slots) {
        if (s.kind !== "list" || s.glue) continue;
        if (row.slots?.some((q) => q.name === s.name && q.noComments)) continue;
        const d = s.nodes.length
          ? Math.max(
              s.nodes[0].from - (cd.node.to + offset),
              cd.node.from + offset - s.nodes[s.nodes.length - 1].to,
              0
            )
          : table.statementSlots?.includes(s.name)
            ? 1e9
            : Infinity;
        if (d < best) {
          best = d;
          target = s;
        }
      }
      if (!target) continue;
      const child = childOf(cd, text, offset);
      child.parent = b;
      child.slot = target;
      const at = target.nodes.findIndex((k) => k.from > child.from);
      target.nodes.splice(at < 0 ? target.nodes.length : at, 0, child);
    }
    blanks(b, row);
    return b;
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
      const child = childOf(cd, text, offset);
      child.parent = b;
      child.slot = slot;
      slot.nodes.push(child);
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
    blank: () => makeNode("blank", [], { value: table.blank ?? DEFAULT_BLANK }),
    describe(node) {
      const key = node.rowKey;
      const row = key ? table.nodes[key] : undefined;
      const label =
        row?.label ??
        (node.kind === "error"
          ? (table.words?.unparsed ?? "unparsed text")
          : node.kind);
      const short = (c: BNode): string => {
        const t = (c.value ?? c.src ?? c.kind).replace(/\s+/g, " ").trim();
        return t.length > 28 ? t.slice(0, 27) + "..." : t;
      };
      if (row?.describe) {
        const said = row.describe
          // `[?slot: text]`: the text only when the slot has blocks (`${name}[?ann:, a ${ann}]`: "x, a Number")
          .replace(/\[\?(\w+):([^\]]*)\]/g, (_m, name: string, text: string) =>
            node.slots
              .find((q) => q.name === name)
              ?.nodes.some((q) => q.kind !== "comment")
              ? text
              : ""
          )
          .replace(
            /\$\{(\w+)(\.length|\.describe|\.and|\.bare|\.spaced|\.aliased|\.header|\.joined|\.colons)?(?:\|([^|}]*)\|([^}]*))?\}/g,
            (_m, name: string, len?: string, one?: string, many?: string) => {
              const sl = node.slots.find((q) => q.name === name);
              if (!sl)
                return name === "value"
                  ? (node.value ?? "")
                  : name === "keyword"
                    ? (node.keyword ?? "")
                    : "";
              const nodes = sl.nodes.filter((q) => q.kind !== "comment");
              if (len === ".length")
                return (
                  nodes.length +
                  (one !== undefined
                    ? " " + (nodes.length === 1 ? one : many)
                    : "")
                );
              // `.describe`: what each block says of itself (a block inside a block); `.and`: "a, b and c", as the old editor lists identifiers
              // `.bare`: the text of each without the quotes around it (a string read aloud)
              if (len === ".bare")
                return nodes
                  .map((q) => short(q).replace(/^(["'])(.*)\1$/s, "$2"))
                  .join(", ");
              if (len === ".describe")
                return nodes.map((q) => lang.describe(q)).join(", ");
              // `.spaced`: parts that follow one another as words, "i < 3" (a refinement, `is%(f)`, says what it is)
              if (len === ".spaced")
                return nodes
                  .map((q) =>
                    q.kind === "refine" ? lang.describe(q) : short(q)
                  )
                  .join(" ");
              // `.aliased`: a list with the word "as" among its blocks, "a as b, c as d"
              if (len === ".aliased")
                return nodes
                  .map(short)
                  .join(", ")
                  .replace(/, as, /g, " as ");
              // `.header`: the clauses of a `for (...;...;...)`, each without the semicolon that ends it
              if (len === ".header")
                return nodes.map((q) => short(q).replace(/;$/, "")).join(", ");
              // `.colons|word|`: the parts of a slice, "1 colon 2, 3": the word where a colon is, commas between the rest
              if (len === ".colons")
                return nodes.reduce((said, q, i) => {
                  const colon = short(q) === ":";
                  const comma =
                    i > 0 && !colon && short(nodes[i - 1]) !== ":" ? "," : "";
                  return `${said}${comma}${i ? " " : ""}${colon ? one?.trim() : short(q)}`;
                }, "");
              // `.joined|word|`: with the word between that the blocks leave out, "E from x"
              if (len === ".joined") return nodes.map(short).join(one ?? " ");
              if (len === ".and")
                return nodes.length < 2
                  ? nodes.map(short).join("")
                  : nodes.slice(0, -1).map(short).join(", ") +
                      (table.words?.and ?? messagesOf(table.messages).and) +
                      short(nodes[nodes.length - 1]);
              return nodes.map(short).join(", ");
            }
          )
          .replace(/:\s*$/, "");
        // (a block whose parts are all empty, as in a half-typed program, still says what it is)
        return said.trim() || label;
      }
      // a value reads as the value first and then what it is: "1, a number"
      if (node.slots.length === 0)
        return node.value
          ? table.words?.leaf
            ? table.words.leaf(node.value, label)
            : `${node.value}, ${withArticle(label)}`
          : label;
      const parts = node.slots
        .map(
          (s) =>
            `${s.nodes.filter((q) => q.kind !== "comment").length} ${s.name}`
        )
        .join(", ");
      return table.words?.compound
        ? table.words.compound(label, parts)
        : `${label} with ${parts}`;
    },
  };
  return lang;
}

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

/** "a number", "an operator" ("a" before the sounds of "u" as in "unary" and "o" as in "one") */
function withArticle(label: string): string {
  return (
    (/^[aeiou]/i.test(label) && !/^(uni|use|one)/i.test(label) ? "an " : "a ") +
    label
  );
}

/* ---------------------------------------------------------------- writing */

export function separatorFor(
  table: BlockTable,
  text: string,
  slot: Slot
): string {
  const own = table.separatorFor?.(slot, text);
  if (own !== undefined) return own;
  return (
    table.separators?.[slot.name] ?? table.separators?.[slot.owner.kind] ?? " "
  );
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
  if (index >= ns.length) {
    // after the last block that is not a comment (text after a line comment would be part of it)
    let last = ns.length - 1;
    while (last > 0 && ns[last].kind === "comment") last--;
    if (ns[last].kind === "comment")
      return { from: ns[last].to, to: ns[last].to, insert: "\n" + snippet };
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
  return { from: at, to: at, insert: snippet + sep };
}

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

/** is the last line of `snippet` a line comment of the table's language, alone on its line (a block with a comment after it is dealt with elsewhere: the comment goes above it)? */
function endsInLineComment(table: BlockTable, snippet: string): boolean {
  const { lineComment, syntax: { blockComment } = {} } = table;
  const t = snippet.slice(snippet.lastIndexOf("\n") + 1).trim();
  return (
    !!lineComment &&
    t.startsWith(lineComment) &&
    !(blockComment && t.startsWith(blockComment[0]))
  );
}

/**
 * The text changes that remove top-level blocks (roots), as the old editor does (its `DeleteRootEdit` and `removeWhitespace`):
 * only the block's text goes and its line stays, blank, where it was: separators are not joined, blank lines are not
 * collapsed, a Python statement's own newline stays so that the lines after it do not move. The one exception is the
 * old editor's whitespace rule, applied within the line and block by block in document order: a space before the block is
 * taken too when a space or the end of the line follows it, and a space after it when it is first on its line.
 * A comment right before a block that goes as well (cut takes the comment with the block) goes in one piece with it.
 */
export function rootRemovals(
  roots: BNode[],
  text?: string
): Map<BNode, TextChange> {
  const sorted = [...roots].sort((a, b) => a.from - b.from || a.to - b.to);
  const out = new Map<BNode, TextChange>();
  if (!text) {
    for (const n of sorted) out.set(n, { from: n.from, to: n.to, insert: "" });
    return out;
  }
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

/** The text change that removes a list element and one separator. */
export function removeChange(node: BNode, text?: string): TextChange {
  return (
    removeChanges([node], text)[0] ?? {
      from: node.from,
      to: node.from,
      insert: "",
    }
  );
}

/**
 * The text changes that remove several blocks (none inside another) from their lists, all against the text they were parsed from.
 * Roots: see rootRemovals. In any other list the blocks to go are taken in runs of neighbours, and each run is one change, so
 * that the separators come out as if the blocks had been removed one at a time and the list printed again (what the old editor
 * does: it removes the child from a copy of the tree and prints the parent): a run that has a kept block after it goes with
 * the separator up to that block (`f(a, b, c)` minus `a`: `f(b, c)`; minus `a` and `b`: `f(c)`); a run at the end goes with the
 * separator before it, from the end of the kept block before it (`f(a)` from minus `b` and `c`; never `(+ 1 )` or `f(a, )`); a
 * run that is the whole list goes with the blanks before it on its line (`(h 4)` minus `4`: `(h)`).
 */
export function removeChanges(nodes: BNode[], text?: string): TextChange[] {
  const out: TextChange[] = [];
  const roots = nodes.filter((n) => !n.slot);
  if (roots.length) out.push(...rootRemovals(roots, text).values());
  const rest = nodes.filter((n) => !!n.slot);
  const slots = new Set(rest.map((n) => n.slot!));
  for (const slot of slots) {
    const ns = slot.nodes;
    const go = new Set(rest.filter((n) => n.slot === slot));
    // only blanks and commas may lie between two blocks that go together or between a block and its separator: anything else
    // (a bracket the grammar does not make a block of, a stray token) is not ours to take
    const sepOnly = (a: number, b: number): boolean =>
      !text || /^[\s,]*$/.test(text.slice(a, b));
    const others = slot.owner.slots
      .filter((q) => q !== slot)
      .flatMap((q) => q.nodes);
    for (let i = 0; i < ns.length; i++) {
      if (!go.has(ns[i])) continue;
      let j = i;
      while (
        j + 1 < ns.length &&
        go.has(ns[j + 1]) &&
        sepOnly(ns[j].to, ns[j + 1].from)
      )
        j++;
      const first = ns[i];
      const last = ns[j];
      // (a list with a sign that needs no separator: what is left of the gap is a comma between two items, nothing beside the sign)
      if (slot.tight && text) {
        const prev = ns[i - 1];
        const next = ns[j + 1];
        const from = prev ? prev.to : first.from;
        const to = next ? next.from : last.to;
        if (
          (prev || next) &&
          sepOnly(from, first.from) &&
          sepOnly(last.to, to)
        ) {
          const comma =
            prev &&
            next &&
            !isTight(text, slot, prev) &&
            !isTight(text, slot, next);
          out.push({ from, to, insert: comma ? ", " : "" });
          i = j;
          continue;
        }
      }
      if (j + 1 < ns.length) {
        // up to the next block of the list, but not over another block of the owner (a comment before the operator) or a stray token
        // (a text that does not parse can list recovered blocks out of order: the next one may start before this one ends)
        let to = Math.max(last.to, ns[j + 1].from);
        for (const o of others)
          if (o.from >= last.to && o.from < to) to = o.from;
        if (text) {
          const gap = text.slice(last.to, to);
          const k = gap.search(/[^\s,]/);
          if (k >= 0) to = last.to + k;
        }
        // (a block that sat right against what is before it (a comment after a block: `7; c`) must not end up against the next one)
        const prevCh = text ? text[first.from - 1] : undefined;
        const nextCh = text ? text[to] : undefined;
        const glue =
          prevCh !== undefined &&
          nextCh !== undefined &&
          !/[\s([{]/.test(prevCh) &&
          !/[\s)\]}]/.test(nextCh) &&
          prevCh !== "," &&
          prevCh !== ";";
        out.push({ from: first.from, to, insert: glue ? " " : "" });
      } else if (i > 0) {
        // the last of a list whose previous element ends with its own newline (a statement): take the node's newline too
        let from = ns[i - 1].to;
        for (const o of others)
          if (o.to <= first.from && o.to > from) from = o.to;
        if (text) {
          const gap = text.slice(from, first.from);
          const k = gap.search(/[^\s,][\s,]*$/);
          if (k >= 0) from += k + 1;
        }
        // (a node that is not after the one before it in the list: a recovered error block of no width, a comment found inside a neighbour)
        from = Math.min(from, first.from);
        // (a compound statement owns its line break: it goes with its whole lines, or the line before would run into the next one)
        if (text && last.to > first.from && text[last.to - 1] === "\n") {
          let ls = first.from;
          while (ls > 0 && /[ \t]/.test(text[ls - 1])) ls--;
          if (ls === 0 || text[ls - 1] === "\n") {
            out.push({ from: ls, to: last.to, insert: "" });
            continue;
          }
        }
        const lastLine =
          !!text &&
          text[last.to] === "\n" &&
          (from === 0 || text[from - 1] === "\n");
        out.push({ from, to: last.to + (lastLine ? 1 : 0), insert: "" });
      } else {
        // the whole list: also the blanks before it on the same line (`(h 4)` -> `(h)`)
        let from = first.from;
        if (text && slot.glue && !slot.owner.keyword) {
          // a part that is written with a sign of its own (`final=False`, `a: int`): the sign goes with it, back to the part before
          let at = -1;
          for (const o of others)
            if (o.to <= from && o.to > at && o.kind !== "comment") at = o.to;
          if (at >= 0 && /^[\s=:]*$/.test(text.slice(at, from))) from = at;
        } else if (text) {
          let a = from;
          while (a > 0 && (text[a - 1] === " " || text[a - 1] === "\t")) a--;
          // (only where what follows closes or ends it: not in `t=>ue`, where the blank is the one before the `=`)
          const next = text[last.to];
          if (
            a > 0 &&
            text[a - 1] !== "\n" &&
            (next === undefined || /[)\]}\n;,:\s]/.test(next))
          )
            from = a;
        }
        let to = last.to;
        if (text && !slot.glue) {
          // the only element, on a line of its own between its brackets (`f(\n    x\n)`): nothing is left between them (`f()`)
          let a = first.from;
          while (a > 0 && /\s/.test(text[a - 1])) a--;
          let b = last.to;
          while (b < text.length && /[\s,]/.test(text[b])) b++;
          if (a > 0 && "([{".includes(text[a - 1]) && ")]}".includes(text[b])) {
            from = a;
            to = b;
          }
        }
        out.push({ from, to, insert: "" });
      }
      i = j;
    }
  }
  return out;
}

/**
 * The text change that inserts `snippet` into an EMPTY list slot: before the closing
 * bracket of its owner (`f()`, `(f)`, `{}`, `[]`). One generic rule, no per-language
 * lines. An owner with no closing bracket (a Python body) cannot be done.
 */
export function insertEmptyChange(
  text: string,
  slot: Slot,
  snippet: string,
  table?: BlockTable
): TextChange {
  const o = slot.owner;
  const own = table?.emptyChange?.(slot, text, snippet);
  if (own) return own;
  // a list with no brackets of its own (a `split`'s rest): right after its place, after a space
  if (table && table.nodes[o.rowKey ?? ""]?.openList)
    return { from: o.to, to: o.to, insert: " " + snippet };
  const close = text[o.to - 1];
  if (!close || !")]}".includes(close))
    throw new Error(
      `insert into an empty ${slot.name}: ${o.kind} has no closing bracket to go before`
    );
  const prev = text[o.to - 2] ?? "";
  const pad = prev === "" || /[\s([{]/.test(prev) ? "" : " ";
  const at = o.to - 1;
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
