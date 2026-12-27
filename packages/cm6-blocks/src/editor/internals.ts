/*
 * The types of the editor object, apart from `createBlockEditor` (lezer-view.ts), so that the parts of the editor that only need the types
 * (the interaction layer, the search, the structured edits, the tree state) do not import the editor.
 */
import type { EditorState } from "@codemirror/state";
import type { BlockEditor, BlockEditorOptions } from "./api";
import type { LezerLanguage } from "../language/lezer";
import type { Renderer } from "../draw/render";
import type { HeightStats } from "../draw/heights";
import type { Search } from "../ui/search";
import type { ActivityExport, LogEntry } from "../feedback/activity";
import type { SoundEvent, SoundName } from "../feedback/sound";
import type { Messages } from "../feedback/messages";
import type { BNode, Doc, Slot, TextChange } from "../model/types";

export interface InternalOptions extends BlockEditorOptions {
  /** lay a touched root over its old nodes (reconcile.ts); false rebuilds it whole (for measuring) */
  reconcile?: boolean;
  /** inside a touched root, take old nodes over without building them where the change is not near; false builds the whole root and compares it (for measuring) */
  anchors?: boolean;
  /** edits after a document with no parse error: look for errors in the roots built again only, not in the whole tree after the change; false walks it (for measuring) */
  fastErrors?: boolean;
  /** roots that no change is near are taken from the old tree without reading their part of the new one; false reads every top-level node of the new tree (for measuring) */
  skipRoots?: boolean;
  /**
   * Freeze every node, slot and list of each state's tree when the state is made (for tests: a write to a node of a published state
   * throws at once, where it is made, instead of corrupting the state later). Off by default: it costs a pass over the new nodes.
   */
  freezeTrees?: boolean;
  /**
   * Find the reads of a node that a later state has replaced (for tests): a node of a state that a later state has superseded throws when
   * `.from`, `.to` or `.parent` is read, unless the read is made through `ed.latest` or inside `allowStale`. Editor code keeps ids, not nodes
   * (stage 2a of doc/experiments/cm6-immutable-tree.md): this finds the code that does not. Needs `freezeTrees`; off by default (it puts an
   * accessor on every node).
   */
  detectStale?: boolean;
  /** how many entries of the activity log are kept (default 200, as the old editor); the oldest are dropped, their changes folded into the log's starting text */
  activityLimit?: number;
  /**
   * A document shorter than this (characters) is read again from nothing after every edit, not incrementally: Lezer's incremental parse can differ
   * from a fresh one, and a small document costs little (about 0.35 ms per KB). Default 10000; 0 always parses incrementally (for testing).
   */
  freshParseBelow?: number;
}

/** the id of a block, and the place it had (one step per level, from the program): what is held across an edit instead of the node */
export interface Held {
  readonly id: number;
  readonly kind: string;
  readonly place: readonly {
    readonly ownerId: number;
    readonly slot: string;
    readonly index: number;
    readonly count: number;
  }[];
}
/** a slot held across an edit: its owner's id (and kind, for a message) and its name */
export interface SlotHeld {
  readonly ownerId: number;
  readonly ownerKind: string;
  readonly name: string;
}

export interface LezerStats {
  edits: number;
  /** edits whose parse started from nothing because the document is shorter than `freshParseBelow` */
  freshParses: number;
  reparses: number;
  widgetsBuilt: number;
  focusRestores: number;
  rootsKept: number;
  rootsRebuilt: number;
  /** touched roots whose old nodes were kept and changed in place (node-level reuse) */
  rootsReconciled: number;
  /** nodes that are new in the tree: built for a rebuilt root, or inserted / replaced inside a reconciled one */
  nodesRebuilt: number;
  /** nodes of reconciled roots compared with their old counterparts (those built new in this update) */
  nodesCompared: number;
  /** old nodes taken over as they are into a new tree, inside a touched root, without building or comparing them (anchors) */
  nodesAnchored: number;
  /** touched roots whose anchors could not all be placed: the old root was dropped and the new one used */
  anchorBails: number;
  /** nodes in the largest root rebuilt so far */
  maxRootNodes: number;
  /** time spent in the field update, in ms: reparse; and the rest (matching, building, positions, decorations) */
  parseMs: number;
  restMs: number;
  /** id index: ids set / deleted in the persistent map (edits and the first state) */
  indexSets: number;
  indexDeletes: number;
  /** look-ups by id (`byId`, `current`, the resolve of the renderer) */
  indexLookups: number;
  /** the maps of a root's own nodes that were made (when a root was first asked) and their inserts */
  indexRootsBuilt: number;
  indexRootInserts: number;
  /** nodes looked at while searching a small root for an id */
  indexNodesVisited: number;
  /** the maps of the roots of a state by id that were made (when a state was first asked) and their inserts */
  indexStatesBuilt: number;
  indexStateInserts: number;
}

/**
 * The editor. It can stand where an `EditorView` is expected (`state`, `dispatch`, `dom`, `focus`, `requestMeasure`, `coordsAtPos`, ...
 * are the view's: see view-surface.ts); `view` is the real `EditorView`. This is the object as the editor's own parts and its tests see it: the
 * public `BlockEditor` (api.ts) and what is not part of it.
 */
export interface EditorInternals extends BlockEditor {
  /** `focusNode` for a block that is drawn: nothing happens, and nothing scrolls, for one that CodeMirror has not drawn */
  focusDrawn(node: BNode): void;
  /** run `fn`, and leave the focus where it is whatever it writes: the block that would have taken it is only remembered (`lastFocused`) */
  leaveFocus(fn: () => void): void;
  readonly doc: Doc;
  readonly language: LezerLanguage;
  readonly renderer: Renderer;
  readonly options: InternalOptions;
  /** the message of the last edit the keyboard or mouse could not make (e.g. insert into an empty list) */
  lastError: string | null;

  roots(): BNode[];
  selection(): BNode[];
  selectedBlocks(): BNode[];
  focusedNode(): BNode | null;
  lastFocused(): BNode | null;
  insertText(slot: Slot, index: number, snippet: string): void;
  parentOfNode(n: BNode): BNode | null;
  slotOfNode(n: BNode): Slot | null;
  /** `n` and the blocks of its list that are pieces of one word with it, cut apart by a parse error (model/glued.ts) */
  wordOf(n: BNode): BNode[];
  /** is all of that word in the list of `n`? */
  isWhole(n: BNode): boolean;
  /** is the gap `index` of `slot` in no such word? */
  isClear(slot: Slot, index: number): boolean;

  insertTemplate(name: string, anchor?: BNode | null): BNode | null;
  /**
   * Write template `name` at a gap (`slot`, `index`) or in place of a blank, as a drop from the toolbar does. Throws where it cannot go
   * (a statement into an expression slot, text pieces). Returns the first hole (or the new block), and is refused, as `insertTemplate`.
   */
  insertTemplateAt(
    name: string,
    target: { slot: Slot; index: number } | { blank: BNode } | { at: number }
  ): BNode | null;

  edit(node: BNode, typed?: string): void;
  /**
   * Set by the interaction layer: text typed or pasted at the top level (outside every block) never reaches the document; this is
   * called with it instead (a microtask later), and opens the pending box (the old editor's "quarantine").
   */
  topLevelInput:
    | ((from: number, to: number, text: string, how: "type" | "paste") => void)
    | null;
  /** open the pending box for text just held back now, not in a microtask (tests that cannot wait) */
  flushTopLevel(): void;
  /** the element of a new pending box at `pos` (a widget in the text); `clearPending` removes it, `pendingAt` is where it is now */
  pendingHost(pos: number): HTMLElement;
  clearPending(): void;
  pendingAt(): number | null;
  /** can a block be put into this list? An empty one with no brackets of its own has no place for one */
  hasPlace(slot: Slot): boolean;
  /** the message that refuses `insertText` with these arguments (the text would not parse), or null */
  refuseInsert(slot: Slot, index: number, snippet: string): string | null;
  /**
   * Top level typing: write `snippet` as new root(s) at the text position `at`. On a line with no block text (a blank line, the
   * ends of the document) it is written exactly there, as one change; next to a block on its line it is a new root at that place in
   * the list (`insertText`: a separator as needed). Returns the range of the text written (one undo step).
   */
  insertAt(at: number, snippet: string): { from: number; to: number };
  /** the message that refuses `insertAt` with these arguments (the text would not parse), or null */
  refuseAt(at: number, snippet: string): string | null;
  /** the message that refuses `replaceText` with these arguments, or null */
  refuseReplace(node: BNode, snippet: string): string | null;
  /**
   * why the user may not take these blocks out, or null: two operands would have no operator between them (`a + b` minus `+`), or an element
   * would lose the name that says how it is read (`<script>`; see `rules` in language/lezer.ts)
   */
  whyStays(nodes: BNode[]): "operator" | "name" | null;
  /**
   * The delete of `nodes` (with `withComments` also of the comments that go with them, as a cut), worked out but not made: the function that
   * makes it, or "words": words that stay would be in no block.
   */
  planDelete(nodes: BNode[], withComments?: boolean): "words" | (() => void);
  /** would these changes take words out of the blocks? An edit of blocks that does is refused (model/loose-words.ts) */
  loosens(changes: TextChange[]): boolean;
  /**
   * What speaks against this paste (`over`: replacing the block; else after / before it): the message on its text, if that does not parse there,
   * how many parse errors the program would have, and whether the paste would take words out of the blocks. Throws when the paste cannot go
   * anywhere ("no place for it beside this block"). Writes nothing.
   */
  askPaste(
    anchor: BNode,
    texts: string[],
    before: boolean,
    over: boolean,
    through?: BNode
  ): { message: string | null; errors: number; words: boolean };
  /** remove a node: out of a list with one separator, or (a "one" slot) put the table's blank there */
  removeNode(node: BNode): void;

  /** remove several nodes in one text change; a beep and an announcement when words that stay would be in no block (`planDelete`) */
  removeNodes(nodes: BNode[], withComments?: boolean): void;

  toggleSelect(node: BNode): "selected" | "unselected" | "refused";

  commentOf(node: BNode): BNode | null;
  commentsOf(node: BNode): BNode[];
  /** is `node` a comment that goes with a block? (Such a comment is not drawn as a block: it is the popup of its block.) */
  isAttachedComment(node: BNode): boolean;
  /** a block's height changed without a document change (an edit box opened or closed): tell CodeMirror to read the line heights again (the gutter's) */
  remeasureHeights(): void;
  /** the roots CodeMirror does not draw are given their estimates again: after a finger's drag, whose grown gaps it measured (heights.ts `seed`) */
  reseedHeights(): void;
  /** the block a comment written for `node` goes with: the outermost block that starts where `node` does and is first on its line */
  commentHost(node: BNode): BNode;

  setComment(node: BNode, words: string, which?: number): void;

  collapse(node: BNode, on: boolean): void;

  collapseRoot(root: BNode, on: boolean): void;
  /** search: the dialog (F3, Ctrl-F, Cmd-F), PageDown / PageUp, the rotor; see search.ts */
  readonly search: Search;
  /** the activity log: what the person did, oldest first, at most `activityLimit` entries (see activity.ts); a copy */
  activityLog(): LogEntry[];
  /** forget the log; the text now is where the next entries start from */
  clearActivityLog(): void;
  /** the log with the text it starts from and how many older entries were dropped: what a bug report would carry, and what `replay` takes */
  exportActivity(): ActivityExport;
  /**
   * Run `fn` as one logged action (an action inside another is part of it). Text changes made inside belong to the entry; if there are none,
   * one is made at the end unless `skip()` says there is nothing to record. For the parts of this package that handle the person's input.
   */
  act<T>(
    action: string,
    target: BNode | null | undefined,
    detail: Record<string, unknown> | undefined,
    fn: () => T,
    skip?: () => boolean
  ): T;
  /** ask for a sound for an event (nothing happens while sounds are off); the player is the option `playSound` */
  sound(name: SoundName, event: SoundEvent): void;
  /** the words the editor says (the table's `messages` over the English ones, in the current locale) */
  readonly msg: Messages;
  /** what was announced, newest last (the last 50) */
  said: string[];
  /** what a list of blocks is made of, as part of a sentence ("2 calls and 1 number"; "nothing" for none); comments are left out */
  describeKinds(nodes: readonly BNode[]): string;

  readAncestors(node: BNode): string | null;

  readChildren(node: BNode): string;

  summarizeBlock(node: BNode): string;

  moveNodes(
    nodes: BNode[],
    target: { slot: Slot; index: number } | { blank: BNode } | { at: number },
    closeLine?: boolean
  ): void;
  /** is `pos` bare whitespace of the program: not inside any top-level block (a drop there inserts at `pos`, as in the old editor) */
  isWhitespaceAt(pos: number): boolean;
  /** does `state` (this editor's, as it is or as an edit would make it) hold a node that spans exactly `from`-`to`, in either mode */
  isNodeIn(state: EditorState, from: number, to: number): boolean;
  /** the source text of each block (see copyText), in the order given */
  copyTexts(nodes: BNode[]): string[];
  /** paste several blocks one after another (as separate elements of one list); one text change */
  pasteTexts(
    anchor: BNode | null,
    texts: string[],
    before?: boolean
  ): BNode | null;

  replaceText(node: BNode, snippet: string): void;

  copyText(node: BNode, withComment?: boolean): string;
  /** `text` with the indentation of a block at `pos` added to its lines after the first, except the lines inside a string that runs over lines (those are the string's text) */
  reindentText(text: string, pos: number): string;

  pasteText(anchor: BNode | null, text: string, before?: boolean): BNode | null;
  /** Move a block to a gap (`slot`, `index`) or onto a blank: ONE text change (cut and paste), one undo step. Throws if the target is inside the block. */
  moveNode(
    node: BNode,
    target: { slot: Slot; index: number } | { blank: BNode }
  ): void;
  /**
   * Paste over a block (the old editor's `ReplaceNodeTarget`): the block and the comment that goes with it are replaced by the
   * text(s), as ONE text change. Several texts (several blocks copied together) are joined as separate elements and need a list slot; a place that
   * takes one block throws. The first pasted block is focused. Returns it, if found.
   */
  replaceWithTexts(node: BNode, texts: string[], through?: BNode): BNode | null;

  isBlank(node: BNode): boolean;
  /** apply one text change as one undo step */
  change(c: TextChange): void;
  focusNode(node: BNode): void;
  /**
   * A block that something holds while edits can come (an edit box, a dialog, a timer): its id, and where it was (the slot and index at
   * each level), to find a neighbour when it is gone. Never the node: an edit gives the block a new copy, and a block can go.
   */
  hold(node: BNode): Held;
  /** the block of the current state that `h` stands for, null if it is gone */
  held(h: Held): BNode | null;
  /** the same for a slot: the owner's id and the slot's name */
  holdSlot(slot: Slot): SlotHeld;
  /** the slot of the current state, null if its owner is gone */
  heldSlot(h: SlotHeld): Slot | null;
  /** focus the block that `h` stands for; if it is gone, the block nearest to the place it had (as `focusNode` does for a gone node) */
  focusHeld(h: Held): void;
  stats(): LezerStats;
  /** counters of the height check (see `HeightStats`) */
  heightStats(): HeightStats;
}
