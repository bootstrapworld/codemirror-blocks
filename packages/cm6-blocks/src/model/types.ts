/*
 * The types the parts of this package share. Nothing here imports CodeMirror or touches the page.
 *
 * The text is the source of truth: every edit is a change of the text, Lezer parses what the text became, and the tree of the new state is
 * made from that parse (advance.ts). The nodes of a published state are never changed. A top-level block that no change is near is shared
 * with the state before; a touched one is copied, and the copy is laid over the new parse (reconcile.ts), so that a block keeps its id, and
 * its element on the page, as far as it is still the same block. The design record is doc/experiments/cm6-immutable-tree.md.
 */

/**
 * A block, as a page or a language sees it. Read only, and good until the next change: hold its `id`, which never changes.
 */
export interface ReadonlyNode {
  readonly id: number;
  /** what it is: "literal", "blank", "call", "define", ..., "program" (the root), "error" (text that does not parse) */
  readonly kind: string;
  /** offsets in the document */
  readonly from: number;
  readonly to: number;
  readonly parent: ReadonlyNode | null;
  /** the slot of `parent` this node is in (null for the program) */
  readonly slot: ReadonlySlot | null;
  /** the children, in the order they are written in the text */
  readonly slots: readonly ReadonlySlot[];
  /** for a literal or a blank: its text as written */
  readonly value?: string;
  /** for a literal: "number" | "string" | "symbol" | "boolean" | "char" | "other" */
  readonly dataType?: string;
  /** the word drawn at the head of a compound node (`define`, `if`); none for a call */
  readonly keyword?: string;
  /** the brackets it is written in (compound nodes only) */
  readonly brackets?: "()" | "[]";
}

/** a named place for children, as a page or a language sees it */
export interface ReadonlySlot {
  readonly name: string;
  readonly kind: "one" | "list";
  readonly owner: ReadonlyNode;
  readonly nodes: readonly ReadonlyNode[];
}

/** the editor's own view of a node (writable: it fills in the nodes of a state it is making). Not exported by the package. */
export interface BNode {
  readonly id: number;
  /**
   * What it is: the `kind` of its row in the language's table ("literal", "call", "if", ...), "blank", "unknown" (what the table has no
   * row for), "program" (the node over the top-level blocks: its only slot is the list "roots") or "error" (a top-level node with no slots
   * that stands for text that does not parse; it is never drawn as a block: the editor shows its text).
   */
  kind: string;
  /** Offsets in the document (kept relative to the top-level block the node is in: see `RootRef` in node.ts). */
  from: number;
  to: number;
  parent: BNode | null;
  /** the slot of `parent` this node is in (null for the program) */
  slot: Slot | null;
  /** The children, in the order they are written in the text. */
  slots: Slot[];
  /** for a literal or a blank: its text as written (`42`, `"hi"`, `x`, `...`) */
  value?: string;
  /** for a literal: "number" | "string" | "symbol" | "boolean" | "char" | "other" */
  dataType?: string;
  /**
   * For a node with a `keyword`, the offset where the keyword ends in the text (so a child can be put right after it, however much
   * space or comment the source has between the bracket and the keyword).
   */
  keywordTo?: number;
  /** modifier words written before the keyword (`async`, `static`, `get`), drawn as a word of their own */
  modifier?: string;
  /** words and signs of its own text after its last child that nothing else draws (`const` after a C++ method), drawn at its end */
  tail?: string;
  /** the word drawn at the head of a compound node (`define`, `cond`, `if`, `lambda`); none for a call */
  keyword?: string;
  /** the brackets it is written in: "()" or "[]" (compound nodes only) */
  brackets?: "()" | "[]";
  /** (set by language/lezer.ts) the exact source the adapter built it from, the table row it came from, and whether it is or holds a Lezer error node */
  src?: string;
  rowKey?: string;
  errored?: boolean;
}

/**
 * A named place for children.
 * - "one": always exactly one node. Deleting it puts a blank (`...`) there.
 * - "list": any number. Nodes are inserted and removed.
 */
export interface Slot {
  readonly name: string;
  readonly kind: "one" | "list";
  readonly owner: BNode;
  nodes: BNode[];
  /** a word or sign drawn before the slot's content (`=`, `of`, `.`), from the table */
  glue?: string;
  /** words and signs of the owner's own text before the slot's content that nothing else draws (`const` in `for (const x of xs)`), drawn before the glue */
  words?: string;
  /** the same between two blocks of a list (the `for` and `in` of `[x for x in y]`), by the index of the block after them: drawn in its gap */
  among?: (string | undefined)[];
  /**
   * The owner's source text BETWEEN the children (and before the first, after the last) is drawn as text pieces, in the gaps
   * (a template string `a ${x} b`: the blocks are the `x`, the pieces are `a ${`, `} b`). Nothing can be inserted into such a slot,
   * and a child that is removed is replaced by the language's blank.
   */
  pieces?: boolean;
  /** a sign that is a part of this list and needs no separator on either side (the `:` of a Python slice), from the table */
  tight?: string;
}

/**
 * The text of the document, read by ranges, for code that should not need it as one string. A string is one, and so is any adapter over
 * a rope (CodeMirror's `Text`: `{ length: doc.length, slice: (a, b) => doc.sliceString(a, b) }`).
 */
export interface TextSource {
  readonly length: number;
  slice(from: number, to: number): string;
}

/** A change of the text: replace [from, to) with `insert`. Offsets are in the text BEFORE the change. */
export interface TextChange {
  from: number;
  to: number;
  insert: string;
  /** the list that `insert` is a new block of, where it is one: two lists can end at the same place, as in Lua's `return f "x"` */
  list?: ReadonlySlot;
}

/** One change of the tree, as `reconcile` finds it: all that the renderer needs in order to patch the page for it. */
export type TreeChange =
  | { type: "insert"; node: BNode; slot: Slot; index: number }
  | { type: "remove"; node: BNode; slot: Slot; index: number }
  /** `old` is out of the tree, `node` is where it was (same slot, same index) */
  | { type: "replace"; old: BNode; node: BNode; slot: Slot; index: number };

/** A language: how text becomes nodes, and how a node is written. */
export interface Language {
  /**
   * Parse `text` (a whole document, or a part of one that starts and ends
   * between top-level forms). Offsets of the nodes are offsets in `text` plus
   * `offset`. Text that does not parse becomes nodes of the kind "error".
   */
  parse(text: string, offset?: number): BNode[];
  /** The text of a node, as it is written. */
  print(node: BNode): string;
  /** A blank: what is left where a node that has to be there is deleted. */
  blank(): BNode;
  /** What a screenreader says of the node. */
  describe(node: BNode): string;
}

/** The document: the program node and the text it stands for. */
export interface Doc {
  readonly language: Language;
  /** kind "program", from 0 to the length of the text, one list slot "roots" */
  readonly program: BNode;
  /** every node in the tree, by id */
  readonly byId: Map<number, BNode>;
}
