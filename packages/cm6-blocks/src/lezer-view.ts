/*
 * EXPERIMENT. The editor with Lezer as the source of the tree (compare view.ts,
 * which keeps its own tree with hand-made operations).
 *
 * One StateField holds the Lezer tree (reparsed incrementally with
 * `TreeFragment.applyChanges`), the block roots, and the decorations of the
 * roots. After EVERY transaction that changes the document the field:
 *   1. reparses incrementally;
 *   2. builds blocks only for the top-level Lezer nodes that are new or changed;
 *      an old root keeps its BNode (and so its element) when its range, mapped
 *      through the change, equals a new top-level node's range and its source
 *      text is unchanged (Lezer gives no identity to statements: they live in
 *      buffers). A changed root is rebuilt whole;
 *   3. fixes the positions of the kept roots (absolute offsets: a walk of the
 *      roots after the change), maps the decorations and adds/drops only the
 *      ones that changed.
 * Every edit made through the editor (insertText, removeNode, replaceText) is a
 * plain text change computed from node ranges and the table's separators,
 * dispatched as an ordinary transaction. There is no separate path for them.
 *
 * Caveat: the field mutates BNodes in place (positions of kept roots), so a
 * state computed by `state.update` and then dropped has already changed them.
 */
import {
  ChangeDesc,
  Compartment,
  EditorSelection,
  EditorState,
  Extension,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import {
  BlockType,
  Decoration,
  DecorationSet,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  invertedEffects,
  isolateHistory,
} from "@codemirror/commands";
import { Tree, TreeFragment } from "@lezer/common";
import type { Parser, SyntaxNode } from "@lezer/common";
import { walk } from "./doc";
import { IdMap } from "./persistent-index";
import { aliveIds, idStateFields, setSelection } from "./id-state";
import { wholeNodes } from "./structured-motion";
import { modeField, setMode, type Mode } from "./mode-state";
import { setSoundsOn, soundField, soundsInitially } from "./sound-state";
import { userMarks } from "./user-marks";
import { BLOCK_MODE_NOTES, forwardView, ViewSurface } from "./view-surface";
import {
  InnerCand,
  BlockTable,
  fillTemplate,
  insertChange,
  insertEmptyChange,
  isDamage,
  LezerLanguage,
  lezerLanguage,
  localesOf,
  localized,
  removeChanges,
  separatorFor,
  joinItems,
  terminatorOf,
  keyOfNode,
  hasError,
  cloneTree,
} from "./lezer";
import { Renderer } from "./render";
import { RootWidget } from "./view";
import { attachInteraction } from "./interact";
import type { Search } from "./search";
import type { BlockEditor, BlockEditorOptions } from "./api";
import {
  ActivityExport,
  createRecorder,
  DEFAULT_LIMIT,
  LogEntry,
} from "./activity";
import { browserPlayer, SoundEvent, SoundName, SoundPlayer } from "./sound";
import { BlockNode, nextId, relativize } from "./node";
import type { RootRef, StartHolder } from "./node";
import { Starts } from "./persistent-starts";
import { contentHash } from "./hash";
import {
  errorOf,
  issueUrl,
  RECENT_MS,
  reportText,
  watchUncaught,
} from "./error-report";
import type { ErrorReport } from "./error-report";
import { describeKinds, summarizeProgram } from "./summary";
import { mergeMessages, messagesOf, phrase, type Messages } from "./messages";
import type { Kind } from "./summary";
import { structuredView, type Host } from "./structured";
import { structuredTyping, type Lexical } from "./structured-typing";
import { structuredEdit } from "./structured-edit";
import { editGuardFilter } from "./edit-guard";
import * as structured from "./structured";
import { END_MESSAGE, errorsIn, explainError, place, refusal } from "./explain";
import { Bail, compatible, reconcile, ReconcileEnv } from "./reconcile";
import type { BNode, Doc, Slot, TextChange } from "./types";
import coreCss from "./css/core.css";
import statementsCssText from "./css/statements.css";

/**
 * The editor's sheets go into the root its element is in (the document, or a shadow root), once each: a `<style data-cm6-blocks="core">` and
 * one for the language (`table.css`). Nothing else in the page is touched.
 */
/**
 * `css` with every selector under `:where(scope)`: the same specificity, but for that language only. The sheet of the statement languages
 * (`statementsCss`) is part of each of their sheets, and the sheets of the languages a page has used stay in it, so a rule of it that was not
 * scoped drew every other language too (a Scheme definition was a block, not a grid, once C++ had been on the page). No at-rules in it.
 */
export function scopeCss(css: string, scope: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(
    /([^{}]+)\{/g,
    (_m, sel: string) =>
      sel
        .split(/,(?![^(]*\))/)
        .map((x) => `${scope} ${x.trim()}`)
        .join(", ") + " {"
  );
}

export function injectSheets(
  el: Element,
  table: { lang?: string; css?: string }
): void {
  const root = el.getRootNode() as Document | ShadowRoot;
  const host: Node = (root as Document).head ?? root;
  const doc = el.ownerDocument;
  const put = (name: string, css: string | undefined): void => {
    if (!css) return;
    const have = Array.from(
      root.querySelectorAll?.("style[data-cm6-blocks]") ?? []
    ).some((s) => s.getAttribute("data-cm6-blocks") === name);
    if (have) return;
    const st = doc.createElement("style");
    st.setAttribute("data-cm6-blocks", name);
    st.textContent = css;
    host.appendChild(st);
  };
  put("core", coreCss);
  // (the statement languages begin their sheet with the shared one)
  const css =
    table.lang && table.css?.startsWith(statementsCssText)
      ? scopeCss(statementsCssText, `:where(.blocks-lang-${table.lang})`) +
        table.css.slice(statementsCssText.length)
      : table.css;
  put(table.lang ?? "lang", css);
}

export interface InternalOptions extends BlockEditorOptions {
  /** lay a touched root over its old nodes (reconcile.ts); false rebuilds it whole, as before the fourth round (for measuring) */
  reconcile?: boolean;
  /** inside a touched root, take old nodes over without building them where the change is not near (the fifth round); false builds the whole root and compares it (for measuring) */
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

/**
 * What the height check did (`ed.heightStats()`), to watch it in the soak for false positives and for cost. Plain counters: nothing is
 * measured or read for them beyond what the check does anyway, except the clock around `heightsStale` (its own cost is the point).
 */
export interface HeightStats {
  /** checks that ran (calls within one frame, and calls while a check is pending, make one) */
  checks: number;
  /** `heightsStale` calls, and how many of them said the page's lines are not the heights CodeMirror holds */
  staleCalls: number;
  staleTrue: number;
  /** milliseconds spent inside `heightsStale` in all (the page's layout is read there) */
  staleMs: number;
  /** `remeasureHeights` calls from anywhere (a collapse, an edit box, the check) and those made by the check itself */
  remeasures: number;
  repairs: number;
  /** repairs after which the line heights CodeMirror holds were the same (nothing changed: the check had cried wolf) */
  falsePositives: number;
  /** repairs after which `heightsStale` still said stale (the repair did not help) */
  stillStale: number;
  /** of the `stillStale` ones, those where the page was no longer stale 1 s after (a lag) and those where it still was */
  stillStaleHealed: number;
  stillStaleNever: number;
  /** checks that found something to repair (stale heights, or a gutter that disagrees with the lines) and did not, because `gutterRepairs` had reached its cap of 2 */
  capped: number;
  /** of those, the ones where the heights were stale (a repair `remeasureHeights` should have made) */
  cappedStale: number;
  /** gutter redraws (`syncGutters`) the check made, when only the numbers disagreed with the lines */
  gutterSyncs: number;
  /** spacers for the lines CodeMirror does not draw that were set to the height of the lines they stand for */
  gapFixes: number;
  /**
   * checks skipped because the editor is not in view (`view.inView`): CodeMirror measures nothing then, by design, so the page's lines
   * always disagree with its heights. Before this guard such an editor (0 px high, below a narrow zoomed window whose toolbar fills it) made
   * most of the soak's stale readings and nearly all of its repairs, none of which changed a height (doc/experiments/cm6-height-measurement.md)
   */
  outOfView: number;
  /** CodeMirror's private height map refused a height given to it (`measuredHeights`): a CodeMirror whose internals changed (6.44 did) */
  privateFailures: number;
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
 * are the view's: see view-surface.ts); `view` is the real `EditorView`.
 */
/** the editor object as the editor's own parts and its tests see it: the public `BlockEditor` (api.ts) and what is not part of it */
export interface EditorInternals extends BlockEditor {
  /** `focusNode` for a block that is drawn: nothing happens, and nothing scrolls, for one that CodeMirror has not drawn */
  focusDrawn(node: BNode): void;
  readonly doc: Doc;
  readonly language: LezerLanguage;
  readonly renderer: Renderer;
  readonly options: InternalOptions;
  /** the message of the last edit the keyboard or mouse could not make (e.g. insert into an empty list) */
  lastError: string | null;

  roots(): BNode[];
  selection(): BNode[];
  selectedBlocks(): BNode[];
  commentOf(node: BNode): BNode | null;
  focusedNode(): BNode | null;
  lastFocused(): BNode | null;
  insertText(slot: Slot, index: number, snippet: string): void;
  parentOfNode(n: BNode): BNode | null;
  slotOfNode(n: BNode): Slot | null;

  insertTemplate(name: string, anchor?: BNode | null): BNode | null;
  /**
   * Write template `name` at a gap (`slot`, `index`) or in place of a blank, as a drop from the toolbar does. Throws where it cannot go
   * (a statement into an expression slot, text pieces). Returns the first hole (or the new block), as `insertTemplate` does.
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
   * the message that refuses this paste (`over`: replacing the block; else after / before it), or null if it parses; throws when the paste
   * cannot go anywhere ("no place for it beside this block"). Writes nothing.
   */
  refusePaste(
    anchor: BNode,
    texts: string[],
    before: boolean,
    over: boolean,
    through?: BNode
  ): string | null;
  /** remove a node: out of a list with one separator, or (a "one" slot) put the table's blank there */
  removeNode(node: BNode): void;

  removeNodes(nodes: BNode[], withComments?: boolean): void;

  toggleSelect(node: BNode): "selected" | "unselected" | "refused";

  commentOf(node: BNode): BNode | null;
  /** is `node` a comment that goes with a block? (Such a comment is not drawn as a block: it is the popup of its block.) */
  isAttachedComment(node: BNode): boolean;
  /** a block's height changed without a document change (an edit box opened or closed): tell CodeMirror to read the line heights again (the gutter's) */
  remeasureHeights(): void;
  /** the block a comment written for `node` goes with: the outermost block that starts where `node` does and is first on its line */
  commentHost(node: BNode): BNode;

  setComment(node: BNode, words: string): void;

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
  /** `text` with `indent` added to its lines after the first, except the lines inside a string that runs over lines (those are the string's text) */
  reindentText(text: string, indent: string): string;

  pasteText(anchor: BNode | null, text: string, before?: boolean): BNode | null;
  /** Move a block to a gap (`slot`, `index`) or onto a blank: ONE text change (cut and paste), one undo step. Throws if the target is inside the block. */
  moveNode(
    node: BNode,
    target: { slot: Slot; index: number } | { blank: BNode }
  ): void;
  /**
   * Paste over a block (the old editor's `ReplaceNodeTarget`, thirteenth round): the block and the comment that goes with it are replaced by the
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

interface LState {
  tree: Tree;
  fragments: readonly TreeFragment[];
  roots: BNode[];
  decos: DecorationSet;
  /** where the Lezer error nodes of the tree are, [from, to] (sorted by from) */
  errs: [number, number][];
  /** what is to be done to the page for the edits that made this state (and those before it that the page does not have yet), newest first */
  patches: PatchList | null;
  /** node id -> id of the root that holds it (persistent: shared with the state before, changed for the roots that an edit rebuilds) */
  ids: IdMap;
  /** root id -> where the root is in `roots` (persistent: changed for the roots that move, which is all those after a root that was added or removed) */
  ranks: IdMap;
  /** where each root starts (persistent: an edit changes the entries of the roots it touches and the one after them; the roots after that are shared as they are) */
  starts: Starts;
  /** a number that is this state's alone (a root's cached start says which state it was read for) */
  stamp: number;
  /** the program node OF THIS STATE: its one slot holds this state's roots (frozen with them), its range is the text of this state. Stage 2c */
  prog: BNode;
}
interface PatchList {
  ops: (() => void)[];
  prev: PatchList | null;
}
const errorsOf = (
  table: BlockTable,
  tree: Tree,
  from = 0
): [number, number][] => {
  const out: [number, number][] = [];
  tree.iterate({
    from,
    enter: (n) => {
      if (isDamage(table, n)) out.push([n.from, n.to]);
    },
  });
  return out;
};

/**
 * Whether the text has anything that is not blank between the top-level nodes of `tree` (before the first, between two, after the last):
 * a tree with no error covers all of the text that is not blank, so something is then missing from it (a fault of an incremental parse)
 */
const lostText = (tree: Tree, text: string): boolean => {
  const c = tree.cursor();
  let at = 0;
  const gap = (to: number): boolean => to > at && /\S/.test(text.slice(at, to));
  if (c.firstChild()) {
    do {
      if (gap(c.from)) return true;
      at = Math.max(at, c.to);
    } while (c.nextSibling());
  }
  return gap(text.length);
};

/**
 * Whether the top-level nodes of `a` that end by `limit` are the top-level nodes of `b` at the same places (the same type, the same range):
 * the text before a change reads as it did, unless the incremental parse that made `b` went wrong
 */
const sameBefore = (a: Tree, b: Tree, limit: number): boolean => {
  const x = a.cursor();
  if (!x.firstChild()) return true;
  const y = b.cursor();
  if (!y.firstChild()) return x.to > limit;
  for (;;) {
    if (x.to > limit) return true;
    if (x.type !== y.type || x.from !== y.from || x.to !== y.to) return false;
    if (!x.nextSibling()) return true;
    if (!y.nextSibling()) return false;
  }
};

/**
 * Whether the top-level nodes of `b` that start after the change (`toB`) are those of `a` that started after it (`toA`), moved by the change
 * (`map`): the same types, the same ranges. The text after a change reads as it did unless the change reaches into it (an unclosed bracket,
 * a changed indentation: then a fresh parse says how) or the incremental parse that made `b` went wrong
 */
const sameAfter = (
  a: Tree,
  b: Tree,
  toA: number,
  toB: number,
  map: ChangeDesc
): boolean => {
  const x = a.cursor();
  const y = b.cursor();
  let hx = x.childAfter(toA);
  let hy = y.childAfter(toB);
  while (hx && x.from <= toA) hx = x.nextSibling();
  while (hy && y.from <= toB) hy = y.nextSibling();
  while (hx && hy) {
    if (
      x.type !== y.type ||
      y.from !== map.mapPos(x.from, 1) ||
      y.to !== map.mapPos(x.to, -1)
    )
      return false;
    hx = x.nextSibling();
    hy = y.nextSibling();
  }
  return !hx && !hy;
};

/**
 * Whether a node around an edit (the node at each end of it and the nodes that hold it, but not the top node) has a child outside its own
 * range: a tree that cannot be, which Lezer's incremental parse makes when it reuses a token that an edit inside a comment changed the
 * extent of (`null` with an unclosed `/* open` typed in it, then an edit in that comment: the comment holds the identifier before it). A
 * fresh parse of the same text has the comment inside the identifier, as the other places where one sits. The cost is the children of the
 * few nodes that hold the edit, not the document
 */
const malformedAround = (
  tree: Tree,
  changes: { fromB: number; toB: number }[]
): boolean => {
  for (const c of changes) {
    for (const [pos, side] of [
      [c.fromB, -1],
      [c.fromB, 1],
      [c.toB, -1],
      [c.toB, 1],
    ] as const) {
      for (let n = tree.resolveInner(pos, side); n.parent; n = n.parent) {
        for (let k = n.firstChild; k; k = k.nextSibling)
          if (k.from < n.from || k.to > n.to) return true;
      }
    }
  }
  return false;
};

/**
 * Whether the top-level nodes around a change (the one before it, and the one that holds its end or comes after it) are other than a fresh
 * parse of just that stretch of text makes of them (`parse`): the types and ranges of ALL the nodes that lie in it, nested ones too (when one statement holds the stretch, its top level is the same whatever Lezer did inside it). Lezer reuses a node that ends
 * before the change though what follows it reaches it: a `function f() ` with no body, then a long comment, then a `{...}` pasted after the
 * comment is the body of a fresh parse and a separate block in the incremental one (the node's lookahead does not see past the comment). The
 * cost is a parse of the two statements and what is between them (and of the change), not of the document
 */
const differsAround = (
  tree: Tree,
  text: string,
  changes: { fromB: number; toB: number }[],
  parse: (text: string) => Tree
): boolean => {
  for (const c of changes) {
    const x = tree.cursor();
    // (the node before the change, not the comments that come between it and the change)
    let from = c.fromB;
    if (x.childBefore(c.fromB)) {
      while (/comment/i.test(x.name) && x.prevSibling());
      from = x.from;
    }
    const y = tree.cursor();
    const to = y.childAfter(c.toB) ? y.to : text.length;
    if (to < from) continue;
    const w = parse(text.slice(from, to)).cursor();
    const z = tree.cursor();
    let hz = z.childAfter(from);
    while (hz && z.from < from) hz = z.nextSibling();
    // every node of the stretch, not only the top-level ones: a statement that holds the whole stretch (one huge `({...` with a long
    // comment in it) has the same top-level node however Lezer placed the comments and the nodes inside it
    let hw = w.firstChild();
    while (hw) {
      if (
        !hz ||
        z.type !== w.type ||
        z.from !== w.from + from ||
        z.to !== w.to + from
      )
        return true;
      hw = w.next();
      hz = z.next();
    }
    if (hz && z.from < to) return true;
  }
  return false;
};

// (a root of no width, which the parser makes when it recovers from an error, has nothing to replace: CodeMirror refuses the decoration)
/* ---- the stale-read detector (option `detectStale`) */

/** the roots that a later state of an editor has replaced (they are in no live tree; every node in one is superseded with it) */
const superseded = new WeakSet<BNode>();
let allowing = 0;
/** the reads of a superseded node that were made (and thrown), for a test or a soak that wants to see them all */
export const staleReads: string[] = [];
/** run `fn` with the detector off: a test that looks at an old state on purpose, or code that is about old nodes (`ed.latest`) */
export function allowStale<T>(fn: () => T): T {
  allowing++;
  try {
    return fn();
  } finally {
    allowing--;
  }
}
/** `parent` of a node becomes an accessor that says when its root has been superseded and the node is read (the value is kept in the closure); `from`, `to` and `keywordTo` say it through the root's start (`gone` of the editor's `StartHolder`) */
function watchStale(n: BNode, root: BNode): void {
  const v = n.parent;
  Object.defineProperty(n, "parent", {
    get(): unknown {
      if (allowing === 0 && superseded.has(root)) {
        const msg = `a stale read: ${n.kind}#${n.id}.parent (a node of a state that a later state has replaced)`;
        staleReads.push(msg + "\n" + (new Error().stack ?? ""));
        throw new Error(msg);
      }
      return v;
    },
    set(): void {
      throw new TypeError(`${n.kind}#${n.id}.parent is frozen`);
    },
    enumerable: true,
    configurable: false,
  });
}
/** a read of the position of a node of a root that a later state has replaced (see `StartHolder.gone`) */
function staleStart(ref: RootRef): void {
  if (allowing === 0 && superseded.has(ref.node)) {
    const msg = `a stale read: ${ref.node.kind}#${ref.node.id}.from/to (a node of a state that a later state has replaced)`;
    staleReads.push(msg + "\n" + (new Error().stack ?? ""));
    throw new Error(msg);
  }
}
/** after the view has taken a state: the roots of the state before that the new one does not hold are superseded (a mark on the root, not on each node in it: an edit near the start drops every root) */
function supersede(before: readonly BNode[], after: readonly BNode[]): void {
  const keep = new Set(after);
  for (const r of before) if (!keep.has(r)) superseded.add(r);
}

/** a root of a state (a node with no parent that is no program and no made-up comment): its parent and slot are the state's program node and its slot, which `parentOf` / `slotOf` give */
const isTop = (n: BNode): boolean =>
  !n.parent && n.id >= 0 && n.kind !== "program";
const drawn = (n: BNode): boolean =>
  n.kind !== "error" &&
  !((n as BlockNode).t === (n as BlockNode).f && isTop(n));
/**
 * What CodeMirror's private `HeightMap.updateHeight` takes as measured heights (its `MeasuredHeights`): the heights of the lines from `from`
 * on, taken one by one. 6.44 added `hasGap` (a line that crosses a gap is still an estimate): none here, every height is the page's.
 * `spec/height-map-private.test.ts` runs the call against the CodeMirror installed, so that a change of this private shape fails a test.
 */
export function measuredHeights(from: number, heights: number[]) {
  return {
    from,
    heights,
    index: 0,
    get more() {
      return this.index < this.heights.length;
    },
    hasGap: () => false,
  };
}
const widgetNode = (d: Decoration): BNode => (d.spec.widget as RootWidget).node;
const count = (n: BNode): number => {
  let c = 0;
  walk(n, () => c++);
  return c;
};
/** every node of `n` that is not inside an anchor (a node of `skip`), and the anchors met */
function walkFresh(
  n: BNode,
  skip: Set<BNode>,
  f: (m: BNode) => void,
  met?: (a: BNode) => void
): void {
  f(n);
  for (const sl of n.slots)
    for (const c of sl.nodes) {
      if (skip.has(c)) met?.(c);
      else walkFresh(c, skip, f, met);
    }
}
/** set every node's parent and slot link right again (after a failed reconcile moved some of them into the old tree) */
function relink(n: BNode): void {
  for (const sl of n.slots)
    for (const c of sl.nodes) {
      c.parent = n;
      c.slot = sl;
      relink(c);
    }
}
function shiftTree(n: BNode, d: number): void {
  walk(n, (m) => {
    m.from += d;
    m.to += d;
    if (m.keywordTo !== undefined) m.keywordTo += d;
  });
}

/** `createBlockEditor(parent, text, options)`, or CodeMirror 6's way: `createBlockEditor({parent, doc, extensions, parser, table, ...})` */
export function createBlockEditor(
  parent: HTMLElement,
  text: string,
  options: InternalOptions
): EditorInternals;
export function createBlockEditor(config: InternalOptions): EditorInternals;
export function createBlockEditor(
  a: HTMLElement | InternalOptions,
  b?: string,
  c?: InternalOptions
): EditorInternals {
  const options = (typeof b === "string" ? c : a) as InternalOptions;
  const parent =
    (typeof b === "string" ? (a as HTMLElement) : options.parent) ??
    document.createElement("div");
  const text = typeof b === "string" ? b : String(options.doc ?? "");
  const { parser } = options;
  const baseTable = options.table;
  const localeList = localesOf(baseTable, options.editorLocales);
  let localeCode = localeList.some((l) => l.code === options.locale)
    ? (options.locale as string)
    : localeList.some((l) => l.code === baseTable.defaultLocale)
      ? (baseTable.defaultLocale as string)
      : localeList[0].code;
  // (the table and the messages are objects that stay the same while the locale changes: everything reads them as they are at the time)
  /** the table's words and the editor's, in `code`: the table's own messages, the editor pack's over them, the table locale's over those */
  const tableIn = (code: string): BlockTable => {
    const t = localized(baseTable, code);
    const pack = options.editorLocales?.[code]?.messages;
    return pack
      ? {
          ...t,
          messages: mergeMessages(
            baseTable.messages,
            pack,
            baseTable.locales?.[code]?.messages
          ),
        }
      : t;
  };
  const table: BlockTable = { ...tableIn(localeCode) };
  const msg: Messages = { ...messagesOf(table.messages) };
  const language = lezerLanguage(parser, table);
  const renderer = new Renderer(language);
  renderer.slotOf = (n) => slotOfN(n);
  /** a block's height changed without a document change (collapse, expand): CodeMirror re-reads the line heights only when its content's height changed or a redraw happened, and the editor box has a fixed height, so it is told (`mustMeasureContent`, the flag its own redraw sets) or the gutter's line numbers keep the old heights */
  const hstats: HeightStats = {
    checks: 0,
    staleCalls: 0,
    staleTrue: 0,
    staleMs: 0,
    remeasures: 0,
    repairs: 0,
    falsePositives: 0,
    stillStale: 0,
    stillStaleHealed: 0,
    stillStaleNever: 0,
    capped: 0,
    cappedStale: 0,
    gutterSyncs: 0,
    gapFixes: 0,
    outOfView: 0,
    privateFailures: 0,
  };
  /**
   * `refresh` also has CodeMirror measure its line height and character width again ("refresh" is its own flag for it): after a zoom or a
   * window of another width those can be the old ones (soak seed 200: a zoom of 4, the heights it held for wrapped lines were those of
   * unwrapped ones, whatever the plain re-read of the lines found) and every height it estimates comes from them.
   */
  const remeasureHeights = (refresh = false): void => {
    hstats.remeasures++;
    (
      view as unknown as { viewState: { mustMeasureContent: unknown } }
    ).viewState.mustMeasureContent = refresh ? "refresh" : true;
    view.requestMeasure();
  };
  /**
   * Runs `fn` once the update or measure that is in progress is over (a microtask, or the next frame when one is still going on). A
   * `dispatch` is refused while CodeMirror updates, and so is a `requestMeasure` from inside its measure loop in effect: a loop that gives up
   * (six rounds) drops the requests it holds without scheduling another measure, so a request made in its last round may never run.
   */
  const afterMeasure = (fn: () => void): void => {
    queueMicrotask(() => {
      if (gone) return;
      if ((view as unknown as { updateState: number }).updateState !== 0) {
        if (typeof requestAnimationFrame !== "undefined")
          requestAnimationFrame(() => {
            if (!gone) fn();
          });
        return;
      }
      fn();
    });
  };
  /**
   * After an edit the heights are read again two frames later: one frame of its own, then a measure round of CodeMirror's (a keyed
   * `requestMeasure`, so that the request comes after the round's own update and one is pending at most), whose write asks for the re-read
   * once that round is over. A block that a drop or a removal moved is, for a frame, laid out without the space of something that comes back
   * (a gap under the mouse): CodeMirror measures that frame, and the observer of the roots may not report the size that follows (the soak:
   * a number of the gutter 20 px off until the next edit).
   * STILL NEEDED (checked with it switched off, the observer of 67a0b839 kept: a 10-minute Chromium soak over seeds 1 to 1420 failed on seed 1252, the
   * very sequence this was added for, with 0 failures in 1422 sequences with it on).
   */
  let laterPending = false;
  const laterKey = {};
  const remeasureLater = (): void => {
    if (laterPending || typeof requestAnimationFrame === "undefined") return;
    laterPending = true;
    requestAnimationFrame(() => {
      laterPending = false;
      if (gone) return;
      view.requestMeasure({
        key: laterKey,
        read: () => null,
        write: () => afterMeasure(() => remeasureHeights()),
      });
    });
  };
  /**
   * CodeMirror's measure loop gives up after six rounds ("Measure loop restarted more than 5 times"): a collapse of everything in a long
   * document shrinks the content by thousands of pixels, and each round re-reads only the lines it draws. The last round's heights are
   * kept but its update is dropped, so the gutter keeps the heights of the round before (line numbers 4 to 8 px off their blocks, and more
   * further down, until the next scroll; soak seeds 3832, 4489, 3034, 3443). After an update that moved the viewport or the heights the
   * numbers are compared with the lines two frames later, and when they disagree the gutter is drawn again from the heights CodeMirror
   * holds (its own `syncGutters`, which only an update that reports a height change calls; a read of the heights from scratch finds
   * nothing new to report, as the heights are right). One try per disagreement.
   */
  let gutterRepairs = 0;
  /**
   * A page whose layout never settles (a hover that changes the line it is over, so that the pointer is over it only every other frame: soak
   * seed 7000562, 412 repairs in one sequence) is found stale again after every repair, and a clean check in between resets the cap of two.
   * The repairs are paid from a bucket that holds `REPAIR_BURST` and gets one back every `REPAIR_REFILL_MS`: a few repairs in a row (a long
   * collapse, a drop) are never refused, a loop is held to about one a second, and its next look is a second away.
   */
  const REPAIR_BURST = 6;
  const REPAIR_REFILL_MS = 1000;
  let repairTokens = REPAIR_BURST;
  let repairTokensAt = 0;
  const takeRepairToken = (): boolean => {
    const now = performance.now();
    repairTokens = Math.min(
      REPAIR_BURST,
      repairTokens + (now - repairTokensAt) / REPAIR_REFILL_MS
    );
    repairTokensAt = now;
    if (repairTokens < 1) return false;
    repairTokens--;
    return true;
  };
  const gutterStale = (): boolean => {
    const els = view.dom.querySelectorAll(".cm-lineNumbers .cm-gutterElement");
    for (const e of Array.from(els) as HTMLElement[]) {
      const n = Number(e.textContent);
      if (!(n >= 1 && n <= view.state.doc.lines)) continue;
      const h = parseFloat(e.style.height);
      if (!(h >= 0)) continue;
      const b = view.lineBlockAt(view.state.doc.line(n).from);
      if (Math.abs(b.height - h) > 1) return true;
    }
    return false;
  };
  /**
   * CodeMirror's own heights of the lines it draws are older than the page: a line is taller than the height CodeMirror holds for it (a
   * block laid out again after a drop, with nothing that told the measure loop: soak seed 9057, `lineWrapping` on, a gutter 5 px off
   * for every line below the block, the numbers and the lines each drawn from a different height until the next scroll).
   */
  const viewportsOf = (): { from: number; to: number }[] =>
    (
      view as unknown as {
        viewState: { viewports?: { from: number; to: number }[] };
      }
    ).viewState.viewports ?? [view.viewport];
  /**
   * An empty line next to the viewport the selection keeps drawn far from the scrolled one (the first line before it, the last after it:
   * soak seeds 4800132 and 5002643, WebKit, right after an undo that put the selection there) is drawn but belongs to no viewport, and
   * CodeMirror measures only the lines of its viewports: the height it holds for it is its estimate (an empty line is estimated taller than
   * it is here), and no re-measure changes that until the line is scrolled to. The heights of such lines are given to its height map as
   * a measure of those lines would (its own `MeasuredHeights`: from, the heights, and a count), and the gutter is drawn from them again.
   */
  const feedUnmeasured = (): boolean => {
    const vs = (view as unknown as { viewState: unknown }).viewState as {
      heightMap?: {
        updateHeight(
          o: unknown,
          off: number,
          force: boolean,
          m: unknown
        ): unknown;
      };
      heightOracle?: unknown;
    };
    if (!vs.heightMap || !vs.heightOracle) return false;
    const vps = viewportsOf();
    let fed = false;
    for (const el of Array.from(
      view.contentDOM.querySelectorAll(":scope > .cm-line")
    ) as HTMLElement[]) {
      let pos: number;
      try {
        pos = view.posAtDOM(el, 0);
      } catch (_) {
        continue;
      }
      if (vps.some((v) => pos >= v.from && pos <= v.to)) continue;
      const b = view.lineBlockAt(pos);
      const h = el.getBoundingClientRect().height / (view.scaleY || 1);
      if (b.height === 0 || !(h > 0) || Math.abs(h - b.height) <= 1) continue;
      try {
        vs.heightMap.updateHeight(
          vs.heightOracle,
          0,
          false,
          measuredHeights(pos, [h])
        );
        fed = true;
      } catch (_) {
        // (a CodeMirror whose height map is not this one: the line stays as it was, and the soak sees the count)
        hstats.privateFailures++;
      }
    }
    return fed;
  };
  const heightsStale = (): boolean => {
    const t0 = performance.now();
    const r = heightsStaleUntimed();
    hstats.staleCalls++;
    hstats.staleMs += performance.now() - t0;
    if (r) hstats.staleTrue++;
    return r;
  };
  const heightsStaleUntimed = (): boolean => {
    const vps = viewportsOf();
    for (const el of Array.from(
      view.contentDOM.querySelectorAll(":scope > .cm-line")
    ) as HTMLElement[]) {
      let pos: number;
      try {
        pos = view.posAtDOM(el, 0);
      } catch (_) {
        continue;
      }
      // (a line that no viewport holds is not measured by CodeMirror, whatever is asked of it: `feedUnmeasured` is what sets its height)
      if (!vps.some((v) => pos >= v.from && pos <= v.to)) continue;
      const b = view.lineBlockAt(pos);
      if (b.height === 0) continue;
      if (Math.abs(el.getBoundingClientRect().height - b.height) > 1)
        return true;
    }
    return false;
  };
  /**
   * The spacers CodeMirror puts for the lines it does not draw (`.cm-gap`) are as high as its height map says the lines they stand for are,
   * read line by line (the bottom of the last line before the next drawn line minus the top of the first). For lines it has not measured the
   * map's estimate for a single line and the estimate for the range disagree by a pixel or two (soak seed 6000: a zoom of 0.64 and a window
   * of another width, a spacer 2 px higher than the top of the line it ends at), so every drawn line sits that far below the place its
   * number is put (the number comes from the top of the line's block). Where a spacer is not as high as the next drawn line's top says,
   * it is set to that: CodeMirror leaves a spacer alone while its own height value does not change, and the next check puts it right again
   * after one that does.
   */
  const fixGaps = (): boolean => {
    const vp = (
      view as unknown as {
        viewState: { viewports: { from: number; to: number }[] };
      }
    ).viewState.viewports;
    if (!vp || vp.length < 1) return false;
    const gaps = Array.from(
      view.contentDOM.querySelectorAll(":scope > .cm-gap")
    ) as HTMLElement[];
    if (!gaps.length) return false;
    const doc = view.state.doc;
    // (the gaps are in document order: before the first viewport, between viewports, after the last)
    const want: number[] = [];
    let pos = 0;
    for (let i = 0; i <= vp.length; i++) {
      const next = i < vp.length ? vp[i] : null;
      const end = next ? next.from - 1 : doc.length;
      if (end > pos) {
        const top = view.lineBlockAt(pos).top;
        // (the line CodeMirror draws after the gap may start before the viewport does: a widget that began above it. The gap ends where
        // that line's own place does, or every line below it sits that far below its number: soak seed 13104990)
        let upTo = next ? next.from : end;
        const sib = gaps[want.length]?.nextElementSibling;
        if (next && sib) {
          try {
            const at = view.posAtDOM(sib, 0);
            if (at >= pos && at < upTo) upTo = at;
          } catch (_) {
            /* (not a place in the document: the viewport's start stands) */
          }
        }
        want.push(
          (next ? view.lineBlockAt(upTo).top : view.lineBlockAt(end).bottom) -
            top
        );
      }
      if (!next) break;
      pos = next.to + 1;
    }
    if (want.length !== gaps.length) return false;
    let off = false;
    gaps.forEach((g, i) => {
      const h = want[i] / (view.scaleY || 1);
      if (Math.abs(parseFloat(g.style.height) - h) > 0.5) {
        off = true;
        g.style.height = h + "px";
      }
    });
    return off;
  };
  /**
   * The gutters' own minimum height is the height of the content, and CodeMirror sets it only in an update that reports a change of
   * geometry. A measure that changes the content's height without one (a collapse of everything at a page zoom of 1.75, soak seed 74987:
   * 3190 px against 3250) leaves it lower than the lines, and the gutter's flex column then shrinks every number a little, so that they drift
   * off their lines more and more down the page; the numbers' own heights are right. It is set to the content's height when it is not.
   */
  const fixGutterMin = (): boolean => {
    let off = false;
    for (const g of Array.from(
      view.dom.querySelectorAll(".cm-gutters")
    ) as HTMLElement[]) {
      const min = parseFloat(g.style.minHeight);
      const want = view.contentHeight / (view.scaleY || 1);
      if (!(Math.abs(min - want) > 0.5)) continue;
      g.style.minHeight = want + "px";
      off = true;
    }
    return off;
  };
  /** the heights CodeMirror holds for the lines it draws (read only after a repair, which is rare) */
  const heightSignature = (): string =>
    view.contentHeight +
    ":" +
    view.viewportLineBlocks.map((b) => b.height).join(",");
  /**
   * Two frames after a repair (one of its own, then a measure round of CodeMirror's, keyed): did it change anything (else the check cried
   * wolf), and is the page still not what CodeMirror holds. Both are reads, taken in the round's read phase; the write only counts.
   */
  const repairedKey = {};
  const afterRepair = (before: string): void => {
    if (typeof requestAnimationFrame === "undefined") return;
    requestAnimationFrame(() => {
      if (gone) return;
      view.requestMeasure({
        key: repairedKey,
        read: () => ({
          same: heightSignature() === before,
          // (an editor that went out of view since the repair: CodeMirror stopped measuring it, which says nothing of the repair)
          stale: view.inView && heightsStaleUntimed(),
        }),
        write: ({ same, stale }) => {
          if (gone) return;
          if (same) hstats.falsePositives++;
          if (stale) {
            hstats.stillStale++;
            judgeLater();
            // (the page did not settle in two frames, e.g. a zoom still being applied: look again, the cap bounds the tries)
            retryCheckLater();
          }
        },
      });
    });
  };
  /**
   * The judgement of the `stillStale` cases: one timer of 1 s, and a count of the cases waiting for it. When it fires the page is read once
   * (a read only, it starts no repair) and all the waiting cases are counted as healed or as never healed by that one answer; a case that
   * comes while the timer runs is judged by it too (so its wait is under 1 s), the next one after it starts a new timer.
   */
  let pendingJudge = 0;
  let judgeTimer: ReturnType<typeof setTimeout> | null = null;
  const judgeLater = (): void => {
    pendingJudge++;
    if (judgeTimer !== null || typeof setTimeout === "undefined") return;
    judgeTimer = setTimeout(() => {
      judgeTimer = null;
      if (gone) return;
      const n = pendingJudge;
      pendingJudge = 0;
      if (heightsStaleUntimed()) hstats.stillStaleNever += n;
      else hstats.stillStaleHealed += n;
    }, 1000);
  };
  /** a later check, after a quiet moment: used where a repair left the page stale and where the cap refused one (the cap is reset first) */
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  /* (a timer, not a measure round: what is waited for is time, 400 ms or the next token of the bucket, and no round comes for that) */
  const retryCheckLater = (resetCap = false, delay = 400): void => {
    if (retryTimer !== null || typeof setTimeout === "undefined") return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (gone) return;
      if (resetCap) gutterRepairs = 0;
      checkGutterLater();
    }, delay);
  };
  /**
   * The check itself, two frames after the call (one of its own, then a measure round of CodeMirror's, keyed so that a check is pending at
   * most once). The read phase holds what is a read of the lines (are the heights CodeMirror holds older than the page); the write phase,
   * which comes after the round's own update of the page, fixes what needs no update (the gaps, the minimum height of the gutters, the
   * heights of the lines no viewport holds) and compares the gutter's numbers with the lines; a repair that asks CodeMirror for an update
   * or a measure is made when the round is over (`afterMeasure`).
   */
  let gutterFrame = false;
  const gutterKey = {};
  const checkGutterLater = (): void => {
    if (gutterFrame || typeof requestAnimationFrame === "undefined") return;
    gutterFrame = true;
    requestAnimationFrame(() => {
      gutterFrame = false;
      if (gone) return;
      view.requestMeasure({
        key: gutterKey,
        read: () => view.inView && heightsStale(),
        write: (heightsOld) => runGutterCheck(heightsOld),
      });
    });
  };
  const runGutterCheck = (heightsOld: boolean): void => {
    if (gone) return;
    // (an editor nobody can see is not measured by CodeMirror: nothing to compare, nothing a repair could change. It is checked again when
    // it comes back: a resize, a scroll or an update that moves the viewport or the heights calls the check)
    if (!view.inView) {
      hstats.outOfView++;
      gutterRepairs = 0;
      return;
    }
    hstats.checks++;
    feedUnmeasured();
    if (fixGaps()) hstats.gapFixes++;
    if (fixGutterMin()) hstats.gapFixes++;
    if (!heightsOld && !gutterStale()) {
      gutterRepairs = 0;
      return;
    }
    if (gutterRepairs++ >= 2) {
      hstats.capped++;
      if (heightsOld) hstats.cappedStale++;
      retryCheckLater(true);
      return;
    }
    // (a draw of the gutter again asks nothing of the page, no measure, and cannot start a loop: it takes no token, which only bound the
    // re-measures. A collapse of everything in a long document changes the heights over and over as the blocks are drawn, each time leaving the
    // gutter behind: with the tokens gone, the gutter stayed wrong for a second after the last change. Soak seed 225, C++)
    if (heightsOld && !takeRepairToken()) {
      hstats.capped++;
      if (heightsOld) hstats.cappedStale++;
      retryCheckLater(false, REPAIR_REFILL_MS);
      return;
    }
    if (heightsOld) {
      hstats.repairs++;
      const before = heightSignature();
      afterMeasure(() => {
        remeasureHeights(true);
        afterRepair(before);
      });
      return;
    }
    hstats.gutterSyncs++;
    afterMeasure(() => {
      const plugins = (
        view as unknown as {
          plugins?: {
            value?: { gutters?: unknown; syncGutters?: unknown };
          }[];
        }
      ).plugins;
      const gutterView = plugins
        ?.map((p) => p.value)
        .find((v) => v && v.gutters && typeof v.syncGutters === "function");
      (
        gutterView as { syncGutters(d: boolean): void } | undefined
      )?.syncGutters(false);
    });
  };
  /**
   * The lines CodeMirror draws are those of its viewport. A scroll in a long document whose content changes height under it (a window a few
   * lines high, blocks that grow once they are drawn) can end the measure loop in the round that moves the viewport, with the update that
   * draws it dropped: the viewport is new, the page still shows the old lines, and the roots that the viewport holds have their elements
   * out of the page (soak seed 604247). A root of the viewport that has no element, or one outside the page, a moment after the editor went
   * quiet, is the sign (seed 4303813: a collapse of everything moved the viewport and the roots it took in were never drawn); an update of nothing draws the viewport again. One try per scroll or update.
   */
  let drawnFrame = false;
  const drawnKey = {};
  /** a root of the viewport that has no element, or one outside the page (a read of the roots and of the page) */
  const rootUndrawn = (): boolean => {
    if (!isBlockMode()) return false;
    const vp = view.viewport;
    const rs = liveValue().roots;
    let lo = 0;
    let hi = rs.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (rs[m].from >= vp.from) hi = m;
      else lo = m + 1;
    }
    for (let k = lo; k < rs.length && rs[k].to <= vp.to; k++) {
      const r = rs[k];
      if (!drawn(r)) continue;
      if (!renderer.has(r) || !renderer.element(r).isConnected) return true;
    }
    return false;
  };
  /**
   * The wait is a frame of its own and then a measure round of CodeMirror's (keyed): the read phase finds the root, and when one is
   * undrawn the update of nothing is made once the round is over (a dispatch is refused inside it).
   */
  const checkDrawnLater = (): void => {
    if (drawnFrame || typeof requestAnimationFrame === "undefined") return;
    drawnFrame = true;
    requestAnimationFrame(() => {
      drawnFrame = false;
      if (gone) return;
      view.requestMeasure({
        key: drawnKey,
        read: rootUndrawn,
        write: (undrawn) => {
          if (undrawn) afterMeasure(() => view.dispatch({}));
        },
      });
    });
  };
  /**
   * The same failure, caught at once. CodeMirror's measure loop gives up after six rounds ("Viewport failed to stabilize": soak seed 8705528,
   * a collapse of everything in a long document, the blocks changing height as they are drawn) and leaves the viewport new and the lines of
   * the old one on the page; nothing draws them until the next change, and CodeMirror's own mouse selection (a press on the text, a drag
   * of a block) asks it for the position under the pointer in the meantime: `posAtCoords` finds no line for the block the height map
   * puts there ("Cannot read properties of null (reading 'length')" in `scanTile`). The check above waits two frames; this one runs as
   * soon as the update that ended in it has finished, and draws again if a line of the
   * viewport is not on the page. At most a few tries in a row (a viewport that never settles is CodeMirror's to settle).
   */
  let redraws = 0;
  let redrawReset: ReturnType<typeof requestAnimationFrame> | null = null;
  const redrawIfUndrawn = (measured: boolean): void => {
    const redraw = (): void => {
      if (gone || redraws >= 4 || !isBlockMode() || !viewportUndrawn()) return;
      redraws++;
      if (redrawReset === null && typeof requestAnimationFrame !== "undefined")
        redrawReset = requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            redrawReset = null;
            redraws = 0;
          })
        );
      view.dispatch({});
    };
    // (after a measure, at once: CodeMirror measures inside its own `posAtCoords`, which goes on to read the page as soon as the measure
    // returns, so a microtask comes too late: Pyret soak seed 10121, a long press. Not for the update of a transaction, whose dispatch has
    // more to do after it)
    if (
      measured &&
      (view as unknown as { updateState: number }).updateState === 0
    )
      redraw();
    else if (typeof queueMicrotask !== "undefined") queueMicrotask(redraw);
  };
  /**
   * true when the page has not drawn what the viewport holds: a line of text of the viewport has no line on the page (the case that
   * `posAtCoords` throws on, also when other lines of the viewport are drawn: Pyret soak seed 10121), or the page has lines and none of
   * them is one that the viewport holds
   */
  const viewportUndrawn = (): boolean => {
    // (CodeMirror's own lookup, as `posAtCoords` makes it; not public)
    const dv = (
      view as unknown as {
        docView?: { lineAt?(pos: number, side: number): unknown };
      }
    ).docView;
    if (
      dv?.lineAt &&
      view.viewportLineBlocks.some(
        (b) =>
          b.type === BlockType.Text &&
          !dv.lineAt!(b.from, 2) &&
          !dv.lineAt!(b.from, -2)
      )
    )
      return true;
    const vp = view.viewport;
    let any = false;
    for (const el of Array.from(
      view.contentDOM.querySelectorAll(":scope > .cm-line")
    )) {
      let pos: number;
      try {
        pos = view.posAtDOM(el, 0);
      } catch (_) {
        continue;
      }
      any = true;
      if (pos >= vp.from && pos <= vp.to) return false;
    }
    return any && view.state.doc.length > 0;
  };
  /** the tree of the state the editor was made with, until it has a view */
  let created: LState | null = null;
  const liveValue = (): LState =>
    view ? view.state.field(field) : (created as LState);
  /**
   * Stage 2d. A node's position is its root's start, in THE STATE THE VIEW HOLDS (or the state `inState` puts forward, for a test that looks
   * at another), plus its offset in the root. The roots' starts are in the state (`LState.starts`), the root's place in `ranks`.
   */
  let forced: LState | null = null;
  let stamps = 0;
  const heldState = (): LState | null =>
    forced ?? (view ? view.state.field(field) : created);
  /** > 0 while `advance` makes a state: no position of a published node may be read from the held state then (it reads by rank, in `v`) */
  let advancing = 0;
  const holder: StartHolder = {
    stamp: () => {
      if (advancing > 0)
        throw new Error(
          "a node's position was read from the held state while a state was being made (read it in the state that is being advanced)"
        );
      return heldState()?.stamp ?? -2;
    },
    where(ref: RootRef): number | undefined {
      const st = heldState();
      if (!st) return undefined;
      const at = st.ranks.get(ref.id);
      if (at === undefined || st.roots[at] !== ref.node) return undefined;
      return st.starts.startOf(at);
    },
    gone: staleStart,
  };
  /**
   * The text of the state the editor was made with, before it has a view. It is the document's own string (CodeMirror reads a line break
   * of CR LF as one LF), not the string that was passed in: the offsets of the nodes are those of the document.
   */
  let createdText: string | null = null;
  let docStr: { doc: unknown; str: string } | null = null;
  /** the text of the document (as one string, kept while the document is the same one) */
  const curText = (): string => {
    if (!view) return createdText ?? text;
    const d = view.state.doc;
    if (!docStr || docStr.doc !== d) docStr = { doc: d, str: d.toString() };
    return docStr.str;
  };
  /**
   * The comment that goes with a block: a comment block that is the sibling directly above it (only a line break and indentation between,
   * and that comment is not the trailing comment of the block before it), or one on the same line after it. Comments stay blocks of their own.
   */
  const commentNames = new Set(
    Object.entries(table.nodes)
      .filter(([, r]) => r.kind === "comment")
      .map(([k]) => k)
  );
  const SIGNS = [
    table.lineComment ?? "",
    "#|",
    "/*",
    table.syntax?.blockComment?.[0] ?? "",
  ].filter(Boolean);
  /**
   * Comments inside a block whose slots are all "one" (a Scheme `define`) are not blocks (there is no list to hold them): they are read from
   * the owner's text (the parser, run on that text alone, finds the comments; those inside a child are the child's) and stand for the
   * comment of the child next to them. They are made up (no id, no slot), and cached while the owner's text is the same.
   */
  const strays = new WeakMap<
    BNode,
    { src: string; at: number; list: BNode[] }
  >();
  const allOne = (o: BNode): boolean =>
    o.kind !== "program" &&
    o.slots.length > 0 &&
    o.slots.every((s) => s.kind === "one" && !s.pieces);
  const strayComments = (owner: BNode): BNode[] => {
    if (!allOne(owner)) return [];
    const src = curText().slice(owner.from, owner.to);
    if (!SIGNS.some((g) => src.includes(g))) return [];
    const have = strays.get(owner);
    if (have && have.src === src && have.at === owner.from) return have.list;
    const kids = owner.slots.flatMap((s) => s.nodes);
    const list: BNode[] = [];
    parser.parse(src).iterate({
      enter(n) {
        if (!commentNames.has(n.name)) return;
        const a = n.from + owner.from;
        const b = n.to + owner.from;
        if (kids.some((k) => k.from <= a && b <= k.to)) return;
        list.push({
          id: -1,
          kind: "comment",
          from: a,
          to: b,
          parent: owner,
          slot: null,
          slots: [],
          value: curText().slice(a, b),
        });
      },
    });
    strays.set(owner, { src, at: owner.from, list });
    return list;
  };
  /** the text change that removes a stray comment: it, and the line break and indentation after it (or the spaces before it) */
  const strayRemoval = (n: BNode): TextChange => {
    const after = /^[ \t]*\r?\n[ \t]*/.exec(curText().slice(n.to, n.to + 400));
    let from = n.from;
    if (!after) while (from > 0 && /[ \t]/.test(curText()[from - 1])) from--;
    return { from, to: n.to + (after ? after[0].length : 0), insert: "" };
  };
  /** does this block have a comment of the kind above in its own text (the renderer repaints the children of such a block after an edit)? */
  const hasStrays = (o: BNode): boolean => strayComments(o).length > 0;
  /** the siblings of a block or comment, in order (the made-up comments of an all-"one" owner among them) */
  const sibsOf = (n: BNode): BNode[] | null => {
    const owner = parentOfN(n);
    if (owner && allOne(owner)) {
      const st = strayComments(owner);
      if (!st.length) return null;
      return [...owner.slots.flatMap((s) => s.nodes), ...st].sort(
        (a, b) => a.from - b.from
      );
    }
    return slotOfN(n) ? slotOfN(n)!.nodes : null;
  };
  const trailing = (a: BNode | undefined, c: BNode): boolean =>
    !!a &&
    a.kind !== "comment" &&
    /^[ \t,]*$/.test(curText().slice(a.to, c.from)) &&
    // (a Python statement owns its line break: a comment right after it is on the next line, not its)
    !curText().slice(a.from, a.to).endsWith("\n");
  /**
   * The ONE place that says which block a comment goes with (everything else asks `ownerOf` / `commentsOf`): the generic rule is the block
   * before it when the comment is after that block on its line, else the block directly after it (only a line break and indentation between).
   */
  const ownerOf = (c: BNode): BNode | null => {
    if (c.kind !== "comment") return null;
    const sibs = sibsOf(c);
    if (!sibs) return null;
    const j = sibs.indexOf(c);
    const ok = (x: BNode | undefined): x is BNode =>
      !!x && x.kind !== "comment" && x.kind !== "error" && !!slotOfN(x);
    const prev = sibs[j - 1];
    const next = sibs[j + 1];
    if (table.attach) {
      const r = table.attach({
        comment: c,
        before: ok(prev) ? prev : null,
        after: ok(next) ? next : null,
        siblings: sibs,
        text: {
          length: curText().length,
          slice: (a, b) => curText().slice(a, b),
        },
      });
      if (r === null) return null;
      // (the language is given the nodes read only: what it hands back is one of them)
      const own = r as BNode | "default";
      if (own !== "default") return ok(own) && sibs.includes(own) ? own : null;
    }
    if (ok(prev) && trailing(prev, c)) return prev;
    if (
      ok(next) &&
      /^[ \t]*\r?\n[ \t]*$/.test(curText().slice(c.to, next.from))
    )
      return next;
    return null;
  };
  /** the comments that go with a block, in text order (the one above it, then the one after it on its line) */
  const commentsOf = (n: BNode): BNode[] => {
    if (!slotOfN(n) || n.kind === "comment" || n.kind === "error") return [];
    const sibs = sibsOf(n);
    if (!sibs) return [];
    const i = sibs.indexOf(n);
    // (a rule may attach a comment to a block that is not next to it: every comment of the list is asked)
    const near = table.attach ? sibs : [sibs[i - 1], sibs[i + 1]];
    return near.filter((c) => c && c.kind === "comment" && ownerOf(c) === n);
  };
  /** the first of them (the one a block shows and edits) */
  const commentOf = (n: BNode): BNode | null => commentsOf(n)[0] ?? null;
  /** the last node of a block and its comments, not counting a comment after the block on its line (a paste goes before that) */
  const tailOf = (n: BNode): BNode => {
    const ns = groupOf(n).nodes.filter(
      (c) => c === n || curText().slice(n.to, c.from).includes("\n")
    );
    return ns[ns.length - 1];
  };
  /** a block that can be collapsed: it has something inside, or it is a comment (collapsed it is only its emoji) */
  const foldable = (n: BNode): boolean =>
    n.kind !== "program" && (n.slots.length > 0 || n.kind === "comment");
  /** a block with the comments that go with it (those in a list: made-up ones are in its text already): the text range and the nodes */
  const groupOf = (n: BNode): { from: number; to: number; nodes: BNode[] } => {
    const cs = commentsOf(n).filter((c) => slotOfN(c));
    const nodes = [...cs, n].sort((a, b) => a.from - b.from);
    return { from: nodes[0].from, to: nodes[nodes.length - 1].to, nodes };
  };
  /** a comment that goes with a block: it is drawn only as that block's popup */
  const isAttached = (n: BNode): boolean =>
    n.kind === "comment" && !!slotOfN(n) && ownerOf(n) !== null;
  renderer.attached = commentOf;
  renderer.isAttached = isAttached;
  renderer.mayHaveStrays = hasStrays;
  const stats: LezerStats = {
    edits: 0,
    freshParses: 0,
    reparses: 0,
    widgetsBuilt: 0,
    focusRestores: 0,
    rootsKept: 0,
    rootsRebuilt: 0,
    rootsReconciled: 0,
    nodesRebuilt: 0,
    nodesCompared: 0,
    nodesAnchored: 0,
    anchorBails: 0,
    maxRootNodes: 0,
    parseMs: 0,
    restMs: 0,
    indexSets: 0,
    indexDeletes: 0,
    indexLookups: 0,
    indexRootsBuilt: 0,
    indexRootInserts: 0,
    indexNodesVisited: 0,
    indexStatesBuilt: 0,
    indexStateInserts: 0,
  };
  const counters = stats as unknown as {
    ops: number;
    reparses: number;
    widgetsBuilt: number;
    focusRestores: number;
    indexRootInserts: number;
    indexNodesVisited: number;
    indexRootsBuilt: number;
    indexStateInserts: number;
    indexStatesBuilt: number;
    indexLookups: number;
  };
  /** the id every state's program node has (stage 2c: a state's program node is its own; this is only its id) */
  const programId = nextId();
  /**
   * The id index (see 'Stage 2b' in doc/experiments/cm6-immutable-tree.md). Each state holds `ids`: a persistent map from the id of a node to
   * the id of the ROOT that holds it, which an edit changes only for the roots it rebuilds or reconciles (a root that is copied to shift its
   * offsets keeps all its ids, so it changes nothing here). The node itself is found in that state's root, in a map of the root's own nodes that
   * is made when the root is first asked and kept with the root object (a copy makes its own, when it is asked). Its place in the state's `roots` is in `ranks`
   * (root id -> position), which changes only for the roots that move.
   */
  const rootMaps = new WeakMap<BNode, Map<number, BNode>>();
  /** a root with more nodes than this gets a map of its nodes (the first look-up that walks past this many makes it) */
  const WALK_LIMIT = 64;
  const nodeInRoot = (r: BNode, id: number): BNode | undefined => {
    let m = rootMaps.get(r);
    if (m) return m.get(id);
    // (most roots are a few nodes: they are searched, which costs less than a map made for each copy of the root)
    let found: BNode | undefined;
    let seen = 0;
    const look = (n: BNode): boolean => {
      if (n.id === id) {
        found = n;
        return true;
      }
      if (++seen > WALK_LIMIT) return true;
      for (const sl of n.slots)
        for (const c of sl.nodes) if (look(c)) return true;
      return false;
    };
    look(r);
    counters.indexNodesVisited += seen;
    if (seen <= WALK_LIMIT) return found;
    const into = (m = new Map<number, BNode>());
    walk(r, (n) => {
      into.set(n.id, n);
      counters.indexRootInserts++;
    });
    counters.indexRootsBuilt++;
    rootMaps.set(r, m);
    return m.get(id);
  };
  /** the roots of a state by id, as a fallback (made when asked: the ranks should always be right, so this is for a state that they are not) */
  const rootIndexes = new WeakMap<LState, Map<number, BNode>>();
  /** the root of the state `v` with this id: by its rank in the state's roots (checked: the fallback is a map of all the state's roots) */
  const rootOf = (v: LState, rid: number): BNode | undefined => {
    const at = v.ranks.get(rid);
    const r = at === undefined ? undefined : v.roots[at];
    if (r && r.id === rid) return r;
    let m = rootIndexes.get(v);
    if (!m) {
      const into = (m = new Map<number, BNode>());
      for (const x of v.roots) {
        into.set(x.id, x);
        counters.indexStateInserts++;
      }
      counters.indexStatesBuilt++;
      rootIndexes.set(v, m);
    }
    return m.get(rid);
  };
  /** the node of the state `v` with this id (null: it has none: an old state answers for its own nodes) */
  const lookup = (v: LState, id: number): BNode | null => {
    counters.indexLookups++;
    if (id === programId) return v.prog;
    const rid = v.ids.get(id);
    if (rid === undefined) return null; // (a gone id: no root is looked at)
    const r = rootOf(v, rid);
    return (r && nodeInRoot(r, id)) ?? null;
  };
  /** the part of `Map` that the editor's callers and tests use, for the live state, answered by `lookup` (it is no map of the nodes) */
  class IdView extends Map<number, BNode> {
    constructor(private readonly of: LState) {
      super();
    }
    override get(id: number): BNode | undefined {
      return lookup(this.of, id) ?? undefined;
    }
    override has(id: number): boolean {
      return lookup(this.of, id) !== null;
    }
    override get size(): number {
      return this.of.ids.size + 1; // (and the program)
    }
  }
  const doc: Doc = {
    language,
    get program(): BNode {
      return liveValue().prog;
    },
    get byId(): Map<number, BNode> {
      return new IdView(liveValue());
    },
  };
  /** the parent / slot of a node in the state the view holds (a root's are the state's program node and its one slot) */
  const parentOfN = (n: BNode): BNode | null =>
    n.parent ?? (isTop(n) ? liveValue().prog : null);
  const slotOfN = (n: BNode): Slot | null =>
    n.slot ?? (isTop(n) ? liveValue().prog.slots[0] : null);
  /** the program node of a state (stage 2c): a small node of its own, with the state's roots as its one slot and the text's length as its end */
  const mkProg = (roots: BNode[], len: number): BNode => {
    const p = new BlockNode(programId, "program");
    p.t = len;
    p.slots.push({ name: "roots", kind: "list", owner: p, nodes: roots });
    if (options.freezeTrees) {
      Object.freeze(p.slots[0]);
      Object.freeze(p.slots);
      Object.freeze(p);
    }
    return p;
  };
  /**
   * The node of the current tree that a node you hold stands for (the same id), or null if there is none now. A state's nodes are never
   * written to, so an edit that moves a block gives the new state a COPY of it: what a caller held across the edit is the old copy, with
   * the old offsets, and `current` finds the new one. A node of the current tree is its own answer.
   */
  const current = (n: BNode): BNode | null => {
    if (n.kind === "program") return liveValue().prog;
    const v = liveValue();
    let top = n;
    while (top.parent) top = top.parent;
    if (isTop(top)) {
      const now = rootOf(v, top.id);
      if (now === top) return n;
      if (now) {
        let found: BNode | null = null;
        const look = (x: BNode): void => {
          if (x.id === n.id) found = x;
          else
            for (const sl of x.slots)
              for (const c of sl.nodes) if (!found) look(c);
        };
        look(now);
        if (found) return found;
      }
    }
    // (a block can have moved to another root: an anchor of a root that was read again is part of the new one. The id index tells)
    return n.id >= 0 ? lookup(v, n.id) : null;
  };
  /**
   * What an entry of the activity log says about the block it is about. A block that is in the tree is read from the current one; one that
   * is gone (a page's call with a node that an edit removed, which is then refused) is read as it was when it went.
   */
  const logTarget = (n: BNode): { kind: string; from: number; to: number } => {
    notStale(n, byId(n.id));
    return allowStale(() => ({ kind: n.kind, from: n.from, to: n.to }));
  };
  /** focus a block and give it back as it is after that: moving the focus can close an edit box, whose text is written (the block may be a new copy) */
  const focusFound = (found: BNode): BNode => {
    ed.focusDrawn(found);
    return byId(found.id) ?? found;
  };
  /** the node of the current state with this id, null if there is none (a block that an edit took out of the tree) */
  const byId = (id: number): BNode | null => lookup(liveValue(), id);
  const decoFor = (n: BNode): Decoration =>
    Decoration.replace({ widget: new RootWidget(n, renderer, counters) });
  const freezeRoots = (roots: BNode[]): BNode[] => {
    if (!options.freezeTrees) return roots;
    const f = (n: BNode, root: BNode): void => {
      if (Object.isFrozen(n)) return; // (a root that two states share, and all that is in it, is frozen already)
      if (options.detectStale) watchStale(n, root);
      Object.freeze(n);
      for (const sl of n.slots) {
        for (const c of sl.nodes) f(c, root);
        Object.freeze(sl.nodes);
        Object.freeze(sl);
      }
      Object.freeze(n.slots);
    };
    for (const r of roots) f(r, r);
    return Object.freeze(roots) as BNode[];
  };

  const field = StateField.define<LState>({
    create(state) {
      const s = state.doc.toString();
      createdText = s;
      const tree = parser.parse(s);
      const roots = language.fromTree(tree, s);
      const starts = Starts.of(roots.map((r) => r.from));
      const decos = Decoration.set(
        roots.filter(drawn).map((r) => decoFor(r).range(r.from, r.to)),
        true
      );
      for (const r of roots) relativize(r, r.from, holder);
      const frozen = freezeRoots(roots);
      return (created = {
        prog: mkProg(frozen, s.length),
        starts,
        stamp: ++stamps,
        tree,
        fragments: TreeFragment.addTree(tree),
        roots: frozen,
        errs: errorsOf(table, tree),
        patches: null,
        ranks: IdMap.empty.batch((b) => {
          roots.forEach((r, i) => b.set(r.id, i));
          stats.indexSets += roots.length;
        }),
        ids: IdMap.empty.batch((b) => {
          for (const r of roots)
            walk(r, (n) => {
              b.set(n.id, r.id);
              stats.indexSets++;
            });
        }),
        decos,
      });
    },
    update(v, tr) {
      if (!tr.docChanged) return v;
      return advance(v, tr, tr.newDoc.toString());
    },
  });
  /**
   * The state after `tr`, a pure function of `v` and `tr` (`v` is not always the state the view holds: a test or a filter makes a state from
   * an old one). The old roots' positions are read from `v` by rank (`fromAt`, `oldFrom`); the new roots are in no state yet: they hold
   * absolute offsets until the end, where they are made relative to their starts. Nothing here reads the editor's held state.
   */
  function advance(v: LState, tr: Transaction, s: string): LState {
    advancing++;
    try {
      return advanceIn(v, tr, s);
    } finally {
      advancing--;
    }
  }
  function advanceIn(v: LState, tr: Transaction, s: string): LState {
    // (the positions of the OLD roots are read from `v` by their rank: nothing here depends on which state the view holds)
    const old = v.roots as BlockNode[];
    // (a start is a walk of the persistent sums, O(log n): the binary searches over the roots ask the same ones again and again)
    const startAt: number[] = new Array<number>(old.length);
    const sAt = (i: number): number =>
      startAt[i] ?? (startAt[i] = v.starts.startOf(i));
    const fromAt = (i: number): number => sAt(i) + old[i].f;
    const toAt = (i: number): number => sAt(i) + old[i].t;
    const rankV = (r: BNode): number => v.ranks.get(r.id) as number;
    const oldFrom = (r: BNode): number => fromAt(rankV(r));
    const oldTo = (r: BNode): number => toAt(rankV(r));
    {
      stats.reparses++;
      // The page is patched for what changed, but not here: a transaction that is made and dropped (a filter, a test) must leave the page
      // as it is. The patches are kept with the new state and made once the view has taken it (`patchPage`, a plugin).
      const ops: (() => void)[] = [];
      let progSlot: Slot | null = null;
      const cr: { fromA: number; toA: number; fromB: number; toB: number }[] =
        [];
      tr.changes.iterChangedRanges((fromA, toA, fromB, toB) =>
        cr.push({ fromA, toA, fromB, toB })
      );
      // (a small document is read from nothing, so the incremental parse's divergences cannot happen; its fresh tree still gives the fragments
      // for the edit that takes the document past the threshold, and with no fragments the guards below are skipped)
      const scratch = s.length < (options.freshParseBelow ?? 10_000);
      if (scratch) stats.freshParses++;
      let frags = scratch ? [] : TreeFragment.applyChanges(v.fragments, cr);
      const tp = performance.now();
      let tree = parser.parse(s, frags);
      // (a tree that had an error and now has none: Lezer's incremental parse can keep the structure that the recovery gave to the text after
      // the error, and the text that is now right reads differently from a fresh parse (a Python body that goes on past its dedent). It is
      // read again from nothing: one parse, only in the edit that mends the text)
      if (!scratch && v.errs.length) {
        let bad = false;
        tree.iterate({
          enter: (n) => {
            if (isDamage(table, n)) bad = true;
            return !bad;
          },
        });
        if (!bad) {
          frags = [];
          tree = parser.parse(s);
        }
      }
      // (Lezer's incremental parse can also lose blocks: after an edit inside a long comment that follows other statements, the tree has the
      // comment and what is after it, and nothing of the statements before it, though there is no error. Text that no top-level node covers
      // is the sign; the cost of being wrong is one more parse)
      if (frags.length && lostText(tree, s)) {
        frags = [];
        tree = parser.parse(s);
      }
      // (and it can read statements BEFORE the change differently, with no error: a Python body that goes on over the statements after it
      // when an edit at the end of the document is undone. The top-level nodes that end before the roots next to the change are what they
      // were, or the parse is read again from nothing: one more parse, the same as when the text is lost)
      if (frags.length && cr.length) {
        let first = Infinity;
        for (const c of cr) first = Math.min(first, c.fromA);
        let lo = 0;
        let hi = v.roots.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (toAt(m) >= first) hi = m;
          else lo = m + 1;
        }
        if (lo > 1 && !sameBefore(v.tree, tree, fromAt(lo - 1))) {
          frags = [];
          tree = parser.parse(s);
        }
      }
      // (and the statements AFTER the change: Lezer can reuse one of them with a body that it keeps from before, over what is now there,
      // after an edit far above it. The top-level nodes after the change are those of the old tree moved by it, or the parse is read again
      // from nothing: the same cost, and a real change of what follows (an unclosed bracket) is read the same way)
      if (frags.length && cr.length) {
        const last = cr[cr.length - 1];
        if (!sameAfter(v.tree, tree, last.toA, last.toB, tr.changes.desc)) {
          frags = [];
          tree = parser.parse(s);
        }
      }
      // (and a node around the change can come out malformed: a child that is not inside it, after an edit inside a comment. One more
      // parse, only for a tree that cannot be right)
      if (frags.length && cr.length && malformedAround(tree, cr)) {
        frags = [];
        tree = parser.parse(s);
      }
      // (and the nodes around the change read as a fresh parse of that stretch alone reads them: one parse of the two nodes and what is
      // between them, and of the whole text only when they differ)
      if (
        frags.length &&
        cr.length &&
        differsAround(tree, s, cr, (t) => parser.parse(t))
      ) {
        frags = [];
        tree = parser.parse(s);
      }
      const tq = performance.now();
      stats.parseMs += tq - tp;

      // Old roots, where they now are. A root is only kept if no change is in it or in its
      // neighbours: error recovery and the layout rules (Python's indentation, JS's automatic
      // semicolons) let text after a root, or before it, change what is inside it.
      const rs = v.roots;
      const affected = new Set<number>();
      for (const c of cr) {
        let lo = 0;
        let hi = rs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (toAt(m) >= c.fromA) hi = m;
          else lo = m + 1;
        }
        const first = lo;
        lo = 0;
        hi = rs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (fromAt(m) > c.toA) hi = m;
          else lo = m + 1;
        }
        const last = lo - 1;
        for (
          let k = Math.max(0, first - 1);
          k <= Math.min(rs.length - 1, last + 1);
          k++
        )
          affected.add(k);
      }
      // The old root at a new position, looked up when asked (not for all of them: that was a pass over every root of the document, with two
      // mapPos each, for each edit). The new position is mapped back, the root found by binary search, and the answer checked the other way round.
      type Old = {
        node: BNode;
        to: number;
        touched: boolean;
        from0: number;
        to0: number;
      };
      const inv = tr.changes.desc.invertedDesc;
      const found = new Map<number, Old | undefined>();
      const old = {
        get(nf: number): Old | undefined {
          if (found.has(nf)) return found.get(nf);
          const p = inv.mapPos(nf, 1);
          let lo = 0;
          let hi = rs.length;
          while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (fromAt(m) >= p) hi = m;
            else lo = m + 1;
          }
          let o: Old | undefined;
          const r = rs[lo];
          if (r && fromAt(lo) === p) {
            const from = tr.changes.mapPos(fromAt(lo), 1);
            const to = tr.changes.mapPos(toAt(lo), -1);
            if (from === nf && to > from)
              o = {
                node: r,
                to,
                touched: affected.has(lo),
                from0: fromAt(lo),
                to0: toAt(lo),
              };
          }
          found.set(nf, o);
          return o;
        },
      };
      // Context: a change can alter how UNCHANGED text after it reads without touching it (an unclosed
      // bracket makes the newlines after it mean nothing; a dedent moves a line out of a body). That
      // always changes the error nodes after the change (found by the fuzzer on a larger program). So: if
      // the error nodes beyond the last root the change touched are not the old ones (moved by the
      // change), no root between the first change and the last error node is kept without being compared.
      // A document that has errors but whose errors the change leaves alone keeps its fast path.
      let firstChange = s.length;
      let firstChangeA = s.length;
      for (const c of cr) {
        firstChange = Math.min(firstChange, c.fromB);
        firstChangeA = Math.min(firstChangeA, c.fromA);
      }
      // A document with no Lezer error before the change: the errors of the new tree are found in the roots that are built again (the others are
      // the old ones, which had none), instead of walking the whole tree after the change; a change that makes errors in roots it does not touch
      // is not seen by this (the slow path below sees it; the fuzzers compare with a fresh parse).
      let lastError = -1;
      let lastAffected = -1;
      affected.forEach((k) => (lastAffected = Math.max(lastAffected, k)));
      // (an error that the change makes in the roots it touches can make the parser read the text after them differently, with no change
      // there: zero-width error nodes where it recovers. The touched part of the new tree is looked at, which is small; no error in it, and
      // none before: the rest is the old text read the same)
      const touchedErr = (): boolean => {
        let lo = firstChange;
        let hi = 0;
        for (const c of cr) hi = Math.max(hi, c.toB);
        for (const k of affected) {
          lo = Math.min(lo, tr.changes.mapPos(fromAt(k), 1));
          hi = Math.max(hi, tr.changes.mapPos(toAt(k), -1));
        }
        // (the top-level node of the new tree that ends the touched part can be longer than the roots that were: an unclosed `(` makes the
        // parser read on over the roots after it, to where it recovers, with a zero-width error at the start of the next statement. The
        // touched part goes to the end of that node, and to the start of the one after it)
        let end: SyntaxNode | null = tree.resolve(hi, -1);
        while (end && end.parent && end.parent.parent) end = end.parent;
        if (end && end.parent) {
          hi = Math.max(hi, end.to);
          const next = end.nextSibling;
          if (next) hi = Math.max(hi, next.from);
        }
        let found = false;
        // (one more at each end: a recovery node of no width at the end of the touched part, `(` + a comment + the recovery, is not inside it)
        tree.iterate({
          from: Math.max(0, lo - 1),
          to: hi + 1,
          enter: (n) => {
            if (isDamage(table, n)) found = true;
            return !found;
          },
        });
        return found;
      };
      const noErrs =
        options.fastErrors !== false && v.errs.length === 0 && !touchedErr();
      let errs: [number, number][] = [];
      if (!noErrs) {
        const merged = new Map<string, [number, number]>();
        // (all of the new tree's: an incremental parse can make an error before the first change, made by the text after it, in a root that no
        // change touches; that root is then not kept)
        for (const e of errorsOf(table, tree)) merged.set(e[0] + ":" + e[1], e);
        errs = [...merged.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        const oldB = lastAffected >= 0 ? toAt(lastAffected) : firstChangeA;
        const newB = tr.changes.mapPos(oldB, 1);
        const oldBeyond = v.errs
          .filter((e) => e[0] >= oldB)
          .map((e) => [
            tr.changes.mapPos(e[0], 1),
            tr.changes.mapPos(e[1], -1),
          ]);
        const newBeyond = errs.filter((e) => e[0] >= newB);
        const sameErrors =
          oldBeyond.length === newBeyond.length &&
          oldBeyond.every(
            (e, i) => e[0] === newBeyond[i][0] && e[1] === newBeyond[i][1]
          );
        // (the roots between two touched ones, which a change in the first can make read differently: their errors, old and new)
        let sameInside = true;
        for (let k = 0; k < rs.length && sameInside; k++) {
          if (affected.has(k) || toAt(k) < firstChangeA || k > lastAffected)
            continue;
          const a0 = tr.changes.mapPos(fromAt(k), 1);
          const b0 = tr.changes.mapPos(toAt(k), -1);
          const was = v.errs
            .filter((e) => e[0] >= fromAt(k) && e[1] <= toAt(k))
            .map((e) => [
              tr.changes.mapPos(e[0], 1),
              tr.changes.mapPos(e[1], -1),
            ]);
          const now = errs.filter((e) => e[0] >= a0 && e[1] <= b0);
          sameInside =
            was.length === now.length &&
            was.every((e, i) => e[0] === now[i][0] && e[1] === now[i][1]);
        }
        // (an error in the touched part, old or new, even where the same ones are left beyond it: how the parser recovers can be read another way
        // in the roots after it with no error of theirs moved, `[]` as an array or as a pattern)
        const nearError =
          errs.some((e) => e[0] <= newB && e[1] >= firstChange) ||
          v.errs.some((e) => e[0] <= oldB && e[1] >= firstChangeA);
        lastError =
          sameErrors && sameInside && !nearError
            ? -1
            : errs.reduce((m, e) => Math.max(m, e[1]), -1);
        // (the text is mended: a broken text can make the parser read a statement anywhere in it another way with no error inside it, a Rust
        // `if x {}` as the struct value `x {}`, so no old root is kept without being read again)
        if (v.errs.length && !errs.length) {
          firstChange = 0;
          lastError = s.length;
        } else if (
          // (mended in part: one of the old errors is gone while others stay, so the same can happen to the text after the change)
          v.errs.some(
            (e) =>
              !merged.has(
                tr.changes.mapPos(e[0], 1) + ":" + tr.changes.mapPos(e[1], -1)
              )
          )
        )
          lastError = s.length;
      }
      // an error of the new tree in an old root before the first change: the old node cannot be kept, it is not what the tree gives
      const errBefore = (from: number, to: number): boolean => {
        if (noErrs || to >= firstChange) return false;
        let lo = 0;
        let hi = errs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (errs[m][0] < from) lo = m + 1;
          else hi = m;
        }
        return (
          (lo < errs.length && errs[lo][0] <= to) ||
          (lo > 0 && errs[lo - 1][1] >= from)
        );
      };
      const kept = new Set<BNode>();
      // Anchors: inside a touched root that holds a change, a block that no change is near (nor its neighbours), with no Lezer error in it, and
      // that is in the old tree at the same place (mapped through the change) with the same table row, is NOT built again: the old node is
      // taken as it is (its subtree moved by the change). Only the rest of the root is built and laid over the old root.
      const anchored = new Set<BNode>();
      const useAnchors =
        options.reconcile !== false &&
        options.anchors !== false &&
        cr.length <= 8;
      const touches = (a: number, b: number): boolean =>
        cr.some((c) => c.fromB <= b && c.toB >= a);
      // the Lezer error nodes in the root being built, read from the NEW tree (the editor's list of errors only has the new ones from the
      // first change on: an error before it can be new, made by text after it)
      let rootErrs: [number, number][] = [];
      let errEnd: number[] = [];
      const errorIn = (a: number, b: number): boolean => {
        let lo = 0;
        let hi = rootErrs.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (rootErrs[m][0] <= b) lo = m + 1;
          else hi = m;
        }
        for (let j = lo - 1; j >= 0 && errEnd[j] >= a; j--)
          if (rootErrs[j][1] >= a) return true;
        return false;
      };
      // The old root that a touched root is laid over is COPIED (the old state is never written to): the copy is what the anchors are taken
      // from and what `reconcile` changes, and what the new state holds.
      const copies = new Map<BNode, BNode>();
      const copyOf = (o: BNode): BNode => {
        let c = copies.get(o);
        if (!c) copies.set(o, (c = cloneTree(o, null, null, oldFrom(o))));
        return c;
      };
      let cur: { o: BNode; idx: Map<string, BNode | null> | null } | null =
        null;
      const indexOf = (o: BNode): Map<string, BNode | null> => {
        const idx = new Map<string, BNode | null>();
        const visit = (n: BNode): void => {
          for (const sl of n.slots)
            for (const c of sl.nodes) {
              const k = keyOfNode(c);
              if (k !== undefined && c.kind !== "error") {
                const id = `${tr.changes.mapPos(c.from, 1)}:${tr.changes.mapPos(c.to, -1)}:${k}`;
                idx.set(id, idx.has(id) ? null : c);
              }
              visit(c);
            }
        };
        visit(o);
        return idx;
      };
      const enter = (from: number, to: number, key: string): void => {
        cur = null;
        if (!useAnchors) return;
        const o = old.get(from);
        if (!o || o.node.kind === "error" || keyOfNode(o.node) !== key) return;
        cur = { o: copyOf(o.node), idx: null };
        rootErrs = [];
        tree.iterate({
          from,
          to,
          enter: (n) => {
            if (isDamage(table, n)) rootErrs.push([n.from, n.to]);
          },
        });
        rootErrs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
        errEnd = [];
        rootErrs.forEach(
          (e, i) => (errEnd[i] = Math.max(e[1], errEnd[i - 1] ?? -1))
        );
        // (a root that is or was broken is built whole: how the parser recovers can change the reading of text far from the error, with no
        // error in it, a Go call `a.b(c)` as a conversion to the type `a.b`)
        if (rootErrs.length || hasError(o.node)) cur = null;
      };
      const inner = (c: InnerCand): BNode | null => {
        if (
          !cur ||
          touches(c.win[0], c.win[1]) ||
          (lastError >= 0 && c.to >= firstChange && c.from <= lastError) ||
          errorIn(c.from, c.to)
        )
          return null;
        const k = (cur.idx ??= indexOf(cur.o)).get(
          `${c.from}:${c.to}:${c.key}`
        );
        if (!k || hasError(k) || anchored.has(k)) return null;
        let lv = 0; // (the old level: the new tree puts it as deep as `c.level`)
        for (
          let p: BNode | null = k;
          p && p.kind !== "program";
          p = parentOfN(p)
        )
          lv++;
        if (lv !== c.level) return null;
        const d = c.from - k.from;
        if (d !== 0) shiftTree(k, d);
        anchored.add(k);
        stats.nodesAnchored++;
        return k;
      };
      const roots = language.fromTree(
        tree,
        s,
        (from, to, key) => {
          const o = old.get(from);
          if (
            !o ||
            o.touched ||
            (lastError >= 0 && to >= firstChange && from <= lastError) ||
            errBefore(from, to) ||
            o.to !== to ||
            keyOfNode(o.node) !== key ||
            hasError(o.node)
          )
            return null;
          kept.add(o.node);
          return o.node;
        },
        enter,
        inner,
        options.skipRoots === false || errs.length > 0
          ? undefined
          : (from, to) => {
              const o = old.get(from);
              if (
                !o ||
                o.touched ||
                (lastError >= 0 && to >= firstChange && from <= lastError) ||
                errBefore(from, to) ||
                o.to !== to ||
                o.node.kind === "error" ||
                hasError(o.node)
              )
                return null;
              kept.add(o.node);
              return o.node;
            }
      );
      if (noErrs)
        for (const r of roots)
          if (!kept.has(r))
            tree.iterate({
              from: r.from,
              to: r.to,
              enter: (n) => {
                if (isDamage(table, n)) errs.push([n.from, n.to]);
              },
            });
      // touched roots: the old nodes are kept as far as they are the same (reconcile.ts)
      const env: ReconcileEnv = {
        anchored: (n) => anchored.has(n),
        // (the patch reads the list as it was when the change was made: the later changes of the same list are made after it)
        apply: (c) => {
          const slot = c.slot;
          const as: Slot = { ...slot, nodes: slot.nodes.slice() };
          ops.push(() => renderer.apply({ ...c, slot: as }));
        },
        refresh: (n) => ops.push(() => renderer.refresh(n)),
        added: (n) =>
          walkFresh(
            n,
            anchored,
            () => {
              stats.nodesRebuilt++;
            },
            () => {
              throw new Bail(); // an anchor inside a node that is new here: it cannot also be where it was
            }
          ),
        removed: (n) => {
          let hit = false;
          walk(n, (m) => {
            if (anchored.has(m)) hit = true;
          });
          if (hit) {
            ops.push(() => renderer.forget(n));
            throw new Bail(); // an anchor inside a node that leaves
          }
        },
      };
      const reconciled = new Map<
        BNode,
        { from0: number; to0: number; node: BNode }
      >();
      /** old roots dropped after a failed reconcile: their own positions were overwritten, these are where they were */
      const bailed = new Map<BNode, { from0: number; to0: number }>();
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (kept.has(r)) continue;
        const o = old.get(r.from);
        if (
          options.reconcile === false ||
          !o ||
          reconciled.has(o.node) ||
          o.node.kind === "error" ||
          r.kind === "error" ||
          !compatible(o.node, r)
        )
          continue;
        let fresh = 0;
        walkFresh(r, anchored, () => fresh++);
        stats.nodesCompared += fresh;
        const target = copyOf(o.node);
        const mark = ops.length;
        try {
          reconcile(target, r, env);
        } catch (e) {
          if (!(e instanceof Bail)) throw e;
          // an anchor could not be placed: the old root is dropped, the new one (anchors and all) is used as it is
          stats.anchorBails++;
          relink(r);
          // (the patches made so far were for the copy, which is dropped with the old root: the root's elements go with it, below)
          ops.length = mark;
          bailed.set(o.node, { from0: o.from0, to0: o.to0 });
          continue;
        }
        reconciled.set(o.node, { from0: o.from0, to0: o.to0, node: target });
        roots[i] = target;
        stats.rootsReconciled++;
      }
      const dropped = v.roots.filter((r) => !kept.has(r) && !reconciled.has(r));
      for (const r of dropped) ops.push(() => renderer.forget(r));
      const fresh: BNode[] = [];
      const placed = new Set(Array.from(reconciled.values(), (x) => x.node));
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (kept.has(r)) {
          // (a kept root is SHARED, whether it is before the change or after it: its offsets are relative to its start, which the new state's
          // `starts` has)
          stats.rootsKept++;
        } else if (!placed.has(r)) {
          fresh.push(r);
          const c = count(r);
          stats.rootsRebuilt++;
          stats.nodesRebuilt += c;
          if (c > stats.maxRootNodes) stats.maxRootNodes = c;
        }
      }
      if (dropped.length || fresh.length)
        ops.push(() => renderer.renumberSlot(progSlot as Slot));

      let decos = v.decos.map(tr.changes);
      // (the widgets are looked up by the id of their root: a root that was copied is the same block)
      const drop = new Set(dropped.filter(drawn).map((r) => r.id));
      const add = fresh
        .filter(drawn)
        .map((r) => decoFor(r).range(r.from, r.to));
      let lo = Infinity;
      let hi = -Infinity;
      for (const r of dropped) {
        if (!drop.has(r.id)) continue;
        const b = bailed.get(r);
        lo = Math.min(lo, tr.changes.mapPos(b ? b.from0 : oldFrom(r), -1));
        hi = Math.max(hi, tr.changes.mapPos(b ? b.to0 : oldTo(r), 1));
      }
      // a reconciled root keeps its widget, unless its range is no longer what the mapped decoration has
      for (const p of reconciled.values()) {
        const r = p.node;
        // (two or more separate changes inside one widget: CodeMirror's tiles for the lines after it come out the wrong length, so the
        // widget is set again then: a block moved into a block that is next to it, and the lines after them were not drawn)
        let inside = 0;
        tr.changes.iterChangedRanges((a, b) => {
          if (a >= p.from0 && b <= p.to0) inside++;
        });
        if (
          !drawn(r) ||
          (inside < 2 &&
            tr.changes.mapPos(p.from0, 1) === r.from &&
            tr.changes.mapPos(p.to0, -1) === r.to)
        )
          continue;
        drop.add(r.id);
        add.push(decoFor(r).range(r.from, r.to));
        lo = Math.min(lo, tr.changes.mapPos(p.from0, -1));
        hi = Math.max(hi, tr.changes.mapPos(p.to0, 1), r.to);
      }
      if (drop.size || add.length) {
        decos = decos.update({
          add,
          sort: true,
          filter: drop.size
            ? (_f, _t, d) => !drop.has(widgetNode(d).id)
            : undefined,
          filterFrom: drop.size ? lo : undefined,
          filterTo: drop.size ? hi : undefined,
        });
      }
      // The id index: the ids of the old roots that are gone or were read again come out (those that still point at them), the ids of the new
      // and read-again roots go in. A root that was kept or only copied keeps all its ids and costs nothing here.
      const ids = v.ids.batch((b) => {
        const out = (r: BNode): void =>
          walk(r, (n) => {
            if (b.get(n.id) === r.id) {
              b.delete(n.id);
              stats.indexDeletes++;
            }
          });
        for (const r of dropped) out(r);
        for (const r of reconciled.keys()) out(r);
        const into = (r: BNode): void =>
          walk(r, (n) => {
            b.set(n.id, r.id);
            stats.indexSets++;
          });
        for (const r of fresh) into(r);
        for (const r of placed) into(r);
      });
      // where each root is: only the roots that are not where they were (after an edit inside a root: none; after a root was added or
      // removed: those after it)
      const gone = new Set(dropped.map((r) => r.id));
      const ranks = v.ranks.batch((b) => {
        for (const id of gone) b.delete(id);
        for (let i = 0; i < roots.length; i++)
          if (v.roots[i]?.id !== roots[i].id || gone.has(roots[i].id)) {
            b.set(roots[i].id, i);
            stats.indexSets++;
          }
      });
      // Where the roots start. The roots that are the same objects at the same places at the start and at the end of the list keep their entries;
      // what is between (and the first root of the end, whose distance from the one before it changed) is worked out and spliced in. A kept root's
      // new start is its old one mapped through the change (read in the state the view still holds: the old one); any other root is still in
      // absolute offsets here, and is made relative below.
      const old0 = v.roots;
      const lim = Math.min(old0.length, roots.length);
      let pre = 0;
      while (pre < lim && old0[pre] === roots[pre]) pre++;
      let suf = 0;
      while (
        suf < lim - pre &&
        old0[old0.length - 1 - suf] === roots[roots.length - 1 - suf]
      )
        suf++;
      const newEnd = roots.length - suf + (suf > 0 ? 1 : 0);
      const oldEnd = old0.length - suf + (suf > 0 ? 1 : 0);
      const advs: number[] = [];
      let prevStart = pre > 0 ? v.starts.startOf(pre - 1) : 0;
      for (let i = pre; i < newEnd; i++) {
        const r = roots[i];
        const st = kept.has(r) ? tr.changes.mapPos(oldFrom(r), 1) : r.from;
        advs.push(st - prevStart);
        prevStart = st;
      }
      const starts = v.starts.splice(pre, oldEnd - pre, advs);
      for (const r of fresh) relativize(r, r.from, holder);
      for (const r of placed) relativize(r, r.from, holder);
      stats.restMs += performance.now() - tq;
      const frozen = freezeRoots(roots);
      const prog = mkProg(frozen, s.length);
      progSlot = prog.slots[0];
      return {
        prog,
        starts,
        stamp: ++stamps,
        ranks,
        ids,
        tree,
        fragments: TreeFragment.addTree(tree, frags),
        roots: frozen,
        decos,
        errs,
        patches: ops.length ? { ops, prev: v.patches } : v.patches,
      };
    }
  }
  /** the patches that are already made, and what the plugin does with the ones that are not */
  let patched: PatchList | null = null;
  const patchPage = ViewPlugin.define(() => ({
    update(u) {
      if (!u.docChanged) return;
      if (options.detectStale)
        supersede(u.startState.field(field).roots, u.state.field(field).roots);
      const list: PatchList[] = [];
      for (let p = u.state.field(field).patches; p && p !== patched; p = p.prev)
        list.push(p);
      patched = u.state.field(field).patches;
      for (let i = list.length - 1; i >= 0; i--) {
        const ops = list[i].ops;
        // (what is done is let go of: a patch holds nodes of the state it was made for, and the chain would hold every state there was)
        list[i].ops = [];
        list[i].prev = null;
        for (const f of ops) f();
      }
    },
  }));

  const compartment = new Compartment();
  const userComp = new Compartment();
  const historyComp = new Compartment();
  let held: (() => void) | null = null;
  class PendingWidget extends WidgetType {
    constructor(readonly el: HTMLElement) {
      super();
    }
    eq(o: PendingWidget): boolean {
      return o.el === this.el;
    }
    toDOM(): HTMLElement {
      return this.el;
    }
    ignoreEvent(): boolean {
      return true;
    }
  }
  const setPending = StateEffect.define<{
    pos: number;
    el: HTMLElement;
  } | null>();
  const pendingField = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(d, tr) {
      d = d.map(tr.changes);
      for (const e of tr.effects)
        if (e.is(setPending))
          d = e.value
            ? Decoration.set([
                Decoration.widget({
                  widget: new PendingWidget(e.value.el),
                  side: 1,
                }).range(e.value.pos),
              ])
            : Decoration.none;
      return d;
    },
    provide: (f) => EditorView.decorations.from(f),
  });
  /** the page's own marks on whole blocks (user-marks.ts); drawn again after each update of the view */
  const marks = userMarks(
    () => view,
    renderer,
    () => liveValue().roots,
    () => [view.state.field(field).decos, view.state.field(pendingField)]
  );
  /**
   * A block that has the focus is taken out of the page when scrolling leaves it outside what CodeMirror draws (the viewport): the page
   * body would have the focus, and the keys would go nowhere. The focus stays in the editor (its text) when that happens: the block
   * reports its loss while the view is being updated (`focusout` with nowhere to go), and the update's listener looks where the focus is.
   */
  let lostBlockFocus = false;
  /** the block that last took the focus and has not given it up: when it is gone from the page with the focus on the body, the focus was lost with it */
  let focusedEl: HTMLElement | null = null;
  /**
   * The block whose element lost the focus to the editor's text because an update replaced the element (a selection that grows, a fold
   * that redraws the root): the block is still there, drawn again, and takes the focus back as soon as it is drawn (soak seeds 10900198,
   * 10900339, 10901509: the next key went to CodeMirror's keymap, not the block's). Dropped when the user acts elsewhere or after a second.
   */
  let lostBlock: { id: number; until: number; scrolled?: boolean } | null =
    null;
  function refocusLostBlock(): boolean {
    if (!lostBlock || gone || !isBlockMode() || holdFocus) return false;
    if (performance.now() > lostBlock.until) {
      lostBlock = null;
      return false;
    }
    const d = view.dom.ownerDocument;
    const a = d.activeElement;
    if (
      a &&
      a !== d.body &&
      a !== d.documentElement &&
      a !== view.contentDOM &&
      a.isConnected
    )
      return false; // (the focus is somewhere on purpose)
    const n = byId(lostBlock.id);
    if (!n || n.kind === "program" || hiddenByFold(n) || isAttached(n))
      return false;
    if (!isDrawn(n)) {
      // (the update moved what CodeMirror draws away from the block: it is scrolled back to, and drawn by the next look)
      if (!lostBlock.scrolled && performance.now() - lastKeyAt < 500) {
        lostBlock.scrolled = true;
        const at = n.from;
        queueMicrotask(() => {
          if (!gone)
            view.dispatch({
              effects: EditorView.scrollIntoView(at, { y: "nearest" }),
            });
        });
      }
      if (performance.now() - lastKeyAt >= 500) lostBlock = null; // (a scroll took it away: it stays away)
      return false;
    }
    lostBlock = null;
    stats.focusRestores++;
    renderer.element(n).focus({ preventScroll: true });
    return d.activeElement === renderer.element(n);
  }
  function keepFocusOnScroll(): void {
    if (refocusLostBlock()) return;
    if (focusedEl && !focusedEl.isConnected) lostBlockFocus = true;
    // (a block that CodeMirror takes out and puts back, as a viewport that is redrawn does, loses the focus in WebKit with no event at all:
    // it is on the page body while the block that had it is in the page again: the block gets it back)
    if (
      focusedEl &&
      focusedEl.isConnected &&
      !gone &&
      isBlockMode() &&
      !holdFocus
    ) {
      const d = view.dom.ownerDocument;
      const a = d.activeElement;
      if (!a || a === d.body || a === d.documentElement) {
        focusedEl.focus({ preventScroll: true });
        if (d.activeElement === focusedEl) return;
      }
    }
    if (!lostBlockFocus) return;
    lostBlockFocus = false;
    focusedEl = null;
    if (gone || !isBlockMode() || holdFocus) return;
    const d = view.dom.ownerDocument;
    const a = d.activeElement;
    if (a && a !== d.body && a !== d.documentElement && a.isConnected) return;
    view.contentDOM.focus({ preventScroll: true });
  }
  /**
   * CodeMirror maps a selection range through a change by mapping its `from` with assoc 1 and its `to` with assoc -1; when a change
   * replaces the whole range (a block replaced, moved or cut: the selection was not set), `from` lands after the new text and `to`
   * before it: an INVERTED range (from > to). The next paste, delete or any `changeByRange` then throws "Invalid change range". A range
   * that comes out inverted becomes a cursor where the replaced text begins.
   */
  const keepRangesOrdered = EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || tr.selection) return tr;
    const sel = tr.startState.selection;
    if (sel.ranges.every((r) => r.empty)) return tr;
    let bad = false;
    const ranges = sel.ranges.map((r) => {
      if (r.empty) return r.map(tr.changes);
      const a = tr.changes.mapPos(r.from, 1);
      const b = tr.changes.mapPos(r.to, -1);
      if (a <= b) return r.map(tr.changes);
      bad = true;
      return EditorSelection.cursor(b);
    });
    return bad
      ? [
          tr,
          {
            selection: EditorSelection.create(ranges, sel.mainIndex),
            sequential: true,
          },
        ]
      : tr;
  });
  /**
   * CodeMirror's own mouse selection (it begins at a press on the text and goes on until the button is let go) keeps the atomic ranges as they
   * were at the press: a text change while it runs (a drop, a cut, a key, an API edit) leaves it with ranges of the old text, and its next
   * move sets a selection past the end of the new one ("Selection points outside of document"). A change while the button is down ends it,
   * as a move with no button down does (its own `move` destroys it then, without selecting).
   */
  let mouseHeld = false;
  const endMouseSelection = (): void => {
    mouseHeld = false;
    view.contentDOM.ownerDocument.dispatchEvent(
      new MouseEvent("mousemove", { buttons: 0 })
    );
  };
  // what the structured and the blocks modes share (stage A: nothing yet; text uses neither); blocks adds its layer on top
  const structuredHost: { whole?: EditorInternals } = {};
  const structuredExtension: Extension = [];
  // structured mode only: the tree shown through the text (block mode draws it itself)
  const structuredPresentation = structuredView(
    structureHost(() => structuredHost.whole)
  );
  // structured mode only: pairs, step-over, whole-pair delete and the gesture filter (stage D); a block's edit box keeps its own rules
  const structuredEditing = structuredTyping({
    ready: () => !!structuredHost.whole && internals.has(structuredHost.whole),
    table: () => table,
    lexical: (s, pos) =>
      lexicalAt(structuredHost.whole as EditorInternals, s, pos),
    errorCount: (s) =>
      lstate(structuredHost.whole as EditorInternals, s).errs.length,
    refuse: (m) => {
      const e = structuredHost.whole as EditorInternals;
      e.sound("beep", "paste-refused");
      e.say(m);
    },
  });
  // structured mode only: delete, cut, copy, paste and move of nodes, by the editor's own edit functions (stage E)
  const structuredEditing2 = structuredEdit({
    ...structureHost(() => structuredHost.whole),
    ready: () => !!structuredHost.whole && internals.has(structuredHost.whole),
    editor: () => structuredHost.whole as EditorInternals,
    errorCount: (s) =>
      lstate(structuredHost.whole as EditorInternals, s).errs.length,
  });
  const blockExtension: Extension = [
    structuredExtension,
    pendingField,
    EditorView.updateListener.of((u) => {
      if (u.docChanged && mouseHeld) endMouseSelection();
      marks();
      keepFocusOnScroll();
      if (u.heightChanged || u.viewportChanged) checkGutterLater();
      if (u.viewportChanged) {
        checkDrawnLater();
        redrawIfUndrawn(!u.transactions.length);
      }
    }),
    // typing or pasting at the top level (no block under the change) is held in a pending box, not written: nothing half-typed
    // reaches the document or the undo history
    EditorState.transactionFilter.of((tr) => {
      const hook = ed.topLevelInput;
      if (!isBlockMode() || !hook || !tr.docChanged) return tr;
      const how = tr.isUserEvent("input.paste")
        ? "paste"
        : tr.isUserEvent("input.type")
          ? "type"
          : null;
      if (!how) return tr;
      let n = 0;
      let from = 0;
      let to = 0;
      let text = "";
      tr.changes.iterChanges((a, b, _c, _d, ins) => {
        n++;
        from = a;
        to = b;
        text = ins.toString();
      });
      if (n !== 1 || text.trim() === "") return tr;
      if (
        liveValue().roots.some(
          (r) =>
            (from < r.to && to > r.from) ||
            (from === to && r.from < from && from < r.to)
        )
      )
        return tr;
      held = () => hook(from, to, text, how);
      queueMicrotask(() => ed.flushTopLevel());
      return [];
    }),
    EditorView.decorations.from(field, (v) => v.decos),
    EditorView.atomicRanges.of((v) => v.state.field(field).decos),
    EditorView.editorAttributes.of({
      class: table.lang ? `blocks-lang-${table.lang}` : "",
    }),
    EditorView.contentAttributes.of({
      role: "tree",
      "aria-label": "program",
      "aria-multiselectable": "true",
    }),
  ];
  const modeListeners = new Set<(m: Mode) => void>();
  let gone = false;
  /** the listeners put on the editor's own elements: taken off by `destroy`, so that an element that something else still holds (a selector cache, a debugger) does not keep the editor alive through them */
  const ownListeners: (() => void)[] = [];
  const listen = (
    t: EventTarget,
    type: string,
    fn: EventListener,
    opts?: boolean | AddEventListenerOptions
  ): void => {
    t.addEventListener(type, fn, opts);
    ownListeners.push(() => t.removeEventListener(type, fn, opts));
  };
  // eslint-disable-next-line prefer-const -- read by closures made before the view exists
  let view: EditorView;
  /** the mode, read from the view's state (the first mode, before there is a view, is blocks) */
  function isBlockMode(): boolean {
    return currentMode() === "blocks";
  }
  function currentMode(): Mode {
    return view ? view.state.field(modeField).mode : "blocks";
  }

  /* ---- focus */

  /*
   * "The node now at this place": ONE function for focus, selection (and collapsing). A place is the path from the program down to a
   * node: at each step the owner, the slot's name, the index in it and how many nodes the slot held. After an edit, the place is
   * walked again from the deepest owner that is still in the tree: the node at the same index of the same slot (clamped), then down
   * the same path as far as it goes. `exact` is false when the place is gone: the slot got shorter (the block was removed), or the
   * path could not be followed to its end.
   */
  interface Step {
    /** the id of the block whose slot it is (a block is looked up by id in the current state: it may have been copied by an edit, or be gone) */
    ownerId: number;
    slot: string;
    index: number;
    count: number;
  }
  interface Snap {
    /** the id of the focused block, null when the focus was in none */
    id: number | null;
    pos: number;
    place: Step[];
    /** the outermost selected blocks (by id), each with its place */
    sel: { id: number; place: Step[] }[];
    /** the outermost collapsed blocks (by id), each with its place */
    folded: { id: number; place: Step[] }[];
    /** the focus was in a box that is no block's (the pending box of top-level typing): where it was; an edit that removes the box gives the focus to a block there */
    boxPos?: number;
  }
  function placeOf(node: BNode): Step[] {
    const steps: Step[] = [];
    for (
      let c: BNode | null = node;
      c && parentOfN(c) && slotOfN(c);
      c = parentOfN(c)
    ) {
      steps.unshift({
        ownerId: parentOfN(c)!.id,
        slot: slotOfN(c)!.name,
        index: slotOfN(c)!.nodes.indexOf(c),
        count: slotOfN(c)!.nodes.length,
      });
    }
    return steps;
  }
  const alive = (n: BNode): boolean => byId(n.id) !== null;
  function resolvePlace(steps: Step[]): { node: BNode | null; exact: boolean } {
    let k = steps.length - 1;
    while (k >= 0 && !byId(steps[k].ownerId)) k--;
    if (k < 0) return { node: null, exact: false };
    let owner = byId(steps[k].ownerId) as BNode;
    let node: BNode | null = owner.kind === "program" ? null : owner;
    for (let i = k; i < steps.length; i++) {
      const st = steps[i];
      const sl = owner.slots.find((q) => q.name === st.slot);
      if (!sl || sl.nodes.length === 0) return { node, exact: false };
      const idx = Math.min(Math.max(st.index, 0), sl.nodes.length - 1);
      node = sl.nodes[idx];
      if (i === steps.length - 1)
        return {
          node,
          exact:
            st.index >= 0 &&
            st.index < sl.nodes.length &&
            sl.nodes.length >= st.count,
        };
      owner = node;
    }
    return { node, exact: false };
  }
  /** a block that can be drawn, near `node`: itself, a neighbour in its slot, then up the parents */
  function nearestDrawn(node: BNode | null): BNode | null {
    let c = node;
    while (c && c.kind !== "program") {
      if (isDrawn(c)) return c;
      const sibs = slotOfN(c) ? slotOfN(c)!.nodes : [];
      const i = sibs.indexOf(c);
      for (let d = 1; d < sibs.length; d++) {
        for (const j of [i - d, i + d])
          if (sibs[j] && isDrawn(sibs[j])) return sibs[j];
      }
      c = parentOfN(c);
    }
    return null;
  }
  const isDrawn = (n: BNode): boolean =>
    drawn(n) &&
    n.kind !== "program" &&
    renderer.has(n) &&
    renderer.element(n).isConnected &&
    !isAttached(n) && // (a comment that goes with a block is not shown: it cannot take the focus)
    !hiddenByFold(n);
  /** is the block inside one that is collapsed (its element is in the page but not shown, and cannot take the focus)? */
  function hiddenByFold(n: BNode): boolean {
    for (let p = parentOfN(n); p && p.kind !== "program"; p = parentOfN(p))
      if (renderer.isCollapsed(p)) return true;
    return false;
  }

  /** the outermost nodes of a set: those whose parent is not in it, each with its place */
  function outermost(set: BNode[]): { id: number; place: Step[] }[] {
    const all = new Set(set.map((n) => n.id));
    return set
      .filter((n) => !(parentOfN(n) && all.has(parentOfN(n)!.id)))
      .map((n) => ({ id: n.id, place: placeOf(n) }));
  }

  function takeSnapshot(): Snap | null {
    if (!view) return null;
    const active = view.dom.ownerDocument.activeElement;
    const node =
      active && view.contentDOM.contains(active)
        ? renderer.nodeOf(active)
        : null;
    const f = node && alive(node) ? node : null; // (nodeOf answers from the current state: alive is a check of the element's id)
    const boxPos =
      !node && active && view.dom.contains(active) && active !== view.contentDOM
        ? (ed.pendingAt() ?? undefined)
        : undefined;
    const sel = renderer.selected().length
      ? outermost(renderer.selected())
      : [];
    const folded = renderer.collapsedNodes().length
      ? outermost(renderer.collapsedNodes())
      : [];
    if (!f && !sel.length && !folded.length && boxPos === undefined)
      return null;
    return {
      id: f ? f.id : null,
      pos: f ? f.from : 0,
      place: f ? placeOf(f) : [],
      sel,
      folded,
      boxPos,
    };
  }

  let moving = false;
  /** after an edit: selection and collapsed state follow the blocks an edit replaced */
  function carryMarks(s: Snap | null): void {
    if (!s) return;
    if (moving) s = { ...s, folded: [] }; // (a move puts the collapsed marks where the blocks went)
    const follow = (
      list: Snap["sel"],
      has: (n: BNode) => boolean,
      put: (n: BNode) => void
    ): void => {
      for (const m of list) {
        if (byId(m.id)) continue; // kept
        // (a block inside one that is gone has nowhere to follow: its marks do not land on a neighbour of the gone one)
        if (m.place.length && !byId(m.place[m.place.length - 1].ownerId))
          continue;
        const r = resolvePlace(m.place);
        if (r.node && r.exact && !has(r.node)) put(r.node);
      }
    };
    follow(
      s.sel,
      (n) => renderer.isSelected(n),
      (n) => renderer.setSelected(n, true)
    );
    follow(
      s.folded,
      (n) => renderer.isCollapsed(n),
      (n) => renderer.setCollapsed(n, true)
    );
  }

  /** the deepest node containing `pos`, else the nearest root before it */
  function deepestAt(pos: number): BNode | null {
    let owner: BNode = liveValue().prog;
    let best: BNode | null = null;
    for (;;) {
      const kids = owner.slots.flatMap((s) => s.nodes);
      const hit =
        kids.find((k) => k.from <= pos && pos < k.to) ??
        (owner.kind === "program"
          ? ([...kids].reverse().find((k) => k.to <= pos) ?? kids[0])
          : undefined);
      if (!hit) return best;
      best = hit;
      if (!(hit.from <= pos && pos < hit.to)) return best;
      owner = hit;
    }
  }

  /**
   * The last block went while a block had the focus: the focus goes to the editor itself (the text), as in the old editor
   * (`focusAfterUndoOrRedo`: "with no block left to focus, keep keyboard focus in the editor"), not to the page body, where a
   * screen reader user hears the editor vanish. Every way the last block can go ends here: it is a net under the transaction. The same
   * when blocks remain but none is drawn yet (a document replaced while scrolled far down: CodeMirror draws the new one after the update).
   */
  function keepFocusInEditor(s: Snap | null): void {
    if (
      !s ||
      (s.id === null && s.boxPos === undefined) ||
      gone ||
      !isBlockMode()
    )
      return;
    const doc_ = view.dom.ownerDocument;
    const active = doc_.activeElement;
    if (active && active !== doc_.body && view.dom.contains(active)) return;
    if (active && active !== doc_.body && active !== doc_.documentElement)
      return; // (the focus went somewhere on purpose)
    if (liveValue().roots.some((r) => r.kind !== "error" && isDrawn(r))) return;
    view.contentDOM.focus({ preventScroll: true });
  }

  /**
   * Focus and history. The old editor stores with each history item the block that had focus before the edit and the one that had it after
   * (`actionFocus`, `commitChanges.ts`); an undo focuses the first, a redo the second (`focusAfterUndoOrRedo`). Here CodeMirror's own history
   * keeps it: an edit's inverse carries an effect that holds the path of the focused block (`invertedEffects`), so the undo transaction brings
   * the focus the edit started from, and the redo item made from it the focus the undo started from (what the edit left). No stacks of ours
   * to keep in step: the history merges, drops and clears the effects with its items. A block is stored as a path (slot name and index at
   * each level from the program), which means the same block in the same text, whatever the objects are by then.
   */
  interface PathStep {
    slot: string;
    index: number;
  }
  /** the focus around one edit: where it was before (an undo goes back to it) and, once the page settles, where the edit left it (a redo) */
  interface FocusCell {
    seq: number;
    before: PathStep[] | null;
    after: PathStep[] | null;
  }
  const focusCellEffect = StateEffect.define<FocusCell>();
  let cellSeq = 0;
  let pendingCells: FocusCell[] = [];
  function pathOf(node: BNode): PathStep[] {
    const steps: PathStep[] = [];
    for (
      let c: BNode | null = node;
      c && parentOfN(c) && slotOfN(c);
      c = parentOfN(c)
    )
      steps.unshift({
        slot: slotOfN(c)!.name,
        index: slotOfN(c)!.nodes.indexOf(c),
      });
    return steps;
  }
  function resolvePath(steps: PathStep[]): BNode | null {
    let owner: BNode = liveValue().prog;
    let node: BNode | null = null;
    for (const st of steps) {
      const sl = owner.slots.find((q) => q.name === st.slot);
      const next = sl && sl.nodes[st.index];
      if (!next) return null;
      node = next;
      owner = next;
    }
    return node;
  }
  function focusedPath(): PathStep[] | null {
    const active = view.dom.ownerDocument.activeElement;
    const node =
      active && view.contentDOM.contains(active)
        ? renderer.nodeOf(active)
        : null;
    return node ? pathOf(node) : null;
  }
  /** the next key or touch, or a microtask after the edit, settles which block the edit left focused: read it then, not while the edit is going */
  function settleHistoryFocus(): void {
    if (!pendingCells.length) return;
    const at = focusedPath();
    for (const c of pendingCells) c.after = at;
    pendingCells = [];
  }
  /**
   * An edit's inverse holds a cell with the focus the edit started from (the page's focus, read while the edit is being made: the DOM is
   * not drawn yet); the undo transaction carries it, and the redo item made from that one carries the same cell.
   */
  const focusInHistory = invertedEffects.of((tr) => {
    if (!tr.docChanged || !view || gone) return [];
    if (tr.isUserEvent("undo") || tr.isUserEvent("redo"))
      return tr.effects
        .filter((e) => e.is(focusCellEffect))
        .map((e) => focusCellEffect.of(e.value));
    const cell: FocusCell = {
      seq: ++cellSeq,
      before: focusedPath(),
      after: null,
    };
    pendingCells.push(cell);
    return [focusCellEffect.of(cell)];
  });
  /**
   * The path an undo or redo transaction goes to, or undefined: an undo the "before" of the first edit of the item, a redo the "after" of
   * the last (a run of typing that CodeMirror merges into one item keeps the first "before" and the last "after").
   */
  function historyTarget(
    trs: readonly Transaction[]
  ): PathStep[] | null | undefined {
    let target: PathStep[] | null | undefined;
    for (const t of trs) {
      const undo = t.isUserEvent("undo");
      if (!t.docChanged || !(undo || t.isUserEvent("redo"))) continue;
      let pick: FocusCell | null = null;
      for (const e of t.effects)
        if (e.is(focusCellEffect)) {
          const c = e.value;
          if (!pick || (undo ? c.seq < pick.seq : c.seq > pick.seq)) pick = c;
        }
      if (pick) target = undo ? pick.before : pick.after;
    }
    return target;
  }
  /** an undo or redo puts focus on the block its history item remembers (when it is in the new text); false when there is none to go to */
  function focusFromHistory(path: PathStep[] | null | undefined): boolean {
    if (!path || gone || !isBlockMode()) return false;
    const found = resolvePath(path);
    const target = found && nearestDrawn(found);
    if (!target || target.kind === "program") return false;
    const el = renderer.element(target);
    if (view.dom.ownerDocument.activeElement !== el) {
      stats.focusRestores++;
      el.focus();
    }
    return true;
  }

  /** an edit that puts focus where it wants (a removal) holds the generic restore back, so that focus does not visit the parent on the way */
  let holdFocus = false;
  function restoreFocus(s: Snap | null, trs: readonly Transaction[]): void {
    if (!s || gone || holdFocus) return;
    const active = view.dom.ownerDocument.activeElement;
    if (active && view.contentDOM.contains(active) && renderer.nodeOf(active))
      return;
    if (s.id === null) {
      // the focus was in a box of the editor that is not a block's (the pending box): if the edit took the box away, a block at its place has it now
      if (s.boxPos === undefined || (active && view.dom.contains(active)))
        return;
      let pos = s.boxPos;
      for (const t of trs) pos = t.changes.mapPos(pos, 1);
      const to = nearestDrawn(deepestAt(pos));
      if (!to || to.kind === "program") return;
      stats.focusRestores++;
      renderer.element(to).focus();
      return;
    }
    let target: BNode | null;
    const kept = byId(s.id);
    if (kept) target = kept;
    else {
      target = resolvePlace(s.place).node;
      if (!target) {
        let pos = s.pos;
        for (const t of trs) pos = t.changes.mapPos(pos, 1);
        target = deepestAt(pos);
      }
    }
    target = nearestDrawn(target);
    if (!target || target.kind === "program") return;
    stats.focusRestores++;
    renderer.element(target).focus();
  }

  /* ---- edits: all plain text changes */

  /** set while `refusePaste` asks what a paste would write: the change is caught, not dispatched */
  let dry: ((c: TextChange) => void) | null = null;
  const DRY = new Error("dry run");
  /**
   * Write `c`, with what the language needs not to run into its neighbours (`adjustChanges`: JavaScript's `;`); `c` is then changed in place to where
   * and what was written, for the callers that go on to find the new block.
   */
  function dispatch(c: TextChange): void {
    if (dry) {
      dry(c);
      throw DRY;
    }
    stats.edits++;
    c.insert ??= ""; // (a change that only deletes may have no `insert`)
    const all = table.adjustChanges?.(currentText(), [c]) ?? [c];
    // (which of the changes is `c`, perhaps with a `;` at its end; a `;` written before it moves it along)
    const own = all.findIndex(
      (x) => x.from === c.from && x.to === c.to && x.insert.startsWith(c.insert)
    );
    const shift = all
      .slice(0, Math.max(own, 0))
      .reduce((n, x) => n + x.insert.length - (x.to - x.from), 0);
    const written = all[own]?.insert ?? c.insert;
    view.dispatch({
      changes: all,
      annotations: [isolateHistory.of("full")],
      userEvent: "input.block",
    });
    Object.assign(c, {
      from: c.from + shift,
      to: c.to + shift,
      insert: written,
    });
  }
  const currentText = () => view.state.doc.toString();
  /** the id of the block that last took the focus (looked up in the current state when it is asked for) */
  let lastId: number | null = null;
  /** the text change that writes `snippet` as element `index` of a list slot (an empty list too) */
  function changeFor(slot: Slot, index: number, snippet: string): TextChange {
    if (slot.pieces)
      throw new Error(
        `nothing can be inserted into the ${slot.name} of a ${slot.owner.kind}: it is text with blocks in it`
      );
    if (slot.nodes.length === 0) {
      if (slot.owner.kind === "program")
        return {
          from: 0,
          to: 0,
          insert: snippet + (view.state.doc.length ? "\n" : ""),
        };
      return insertEmptyChange(currentText(), slot, snippet, table);
    }
    return insertChange(table, currentText(), slot, index, snippet);
  }
  /** a line comment (not a block comment: it ends at the line's end, which is what makes it swallow what follows) */
  const isLineComment = (text: string): boolean =>
    !!table.lineComment && text.startsWith(table.lineComment);
  /** the text on the line of `pos` before it, in the text as `before` ends with it */
  const lineBefore = (before: string): string =>
    before.slice(before.lastIndexOf("\n") + 1);
  /**
   * Decision (TO BE REVISITED, doc/experiments/cm6-api-map.md): a block that goes with a line comment AFTER it on its line
   * (`x = 1  # c`) is written with the comment on its own line directly above the block (`# c`, a line break, the indentation, the
   * block) when the comment would swallow the text after it, so that the comment still goes with the block (`ownerOf`) and the text
   * still parses. The comment starts its line too (a comment after another block on its line would go with that block).
   */
  function ownLineChange(
    slot: Slot,
    index: number,
    snippet: string
  ): TextChange {
    const change = changeFor(slot, index, snippet);
    if (!table.lineComment || slot.pieces) return change;
    let c: BNode | undefined;
    try {
      const roots = language.parse(snippet);
      c = roots[roots.length - 1];
    } catch {
      return change;
    }
    const last = snippet.replace(/\s+$/, "");
    if (
      !c ||
      c.kind !== "comment" ||
      c.to !== last.length ||
      !isLineComment(snippet.slice(c.from, c.to)) ||
      !snippet.slice(0, c.from).trim() ||
      lineBefore(snippet.slice(0, c.from)).trim() === ""
    )
      return change;
    const t = currentText();
    const off = change.insert.indexOf(snippet);
    if (off < 0) return change;
    const after = (change.insert.slice(off + c.to) + t.slice(change.to)).split(
      "\n"
    )[0];
    if (!after.trim()) return change;
    const ref = slot.nodes[Math.min(index, slot.nodes.length - 1)];
    const ind = indentAt(ref ? ref.from : slot.owner.from);
    const above =
      snippet.slice(c.from, c.to) +
      "\n" +
      ind +
      snippet.slice(0, c.from).replace(/\s+$/, "");
    const first = changeFor(slot, index, above);
    const at = first.insert.indexOf(above);
    const prefix = lineBefore(
      t.slice(0, first.from) + first.insert.slice(0, at)
    );
    if (!prefix.trim()) return first;
    // (the comment starts a line: no space is left at the end of the one before it)
    const lead = first.insert.slice(0, at).replace(/[ \t]+$/, "");
    let from = first.from;
    if (at === 0) while (/[ \t]/.test(t[from - 1] ?? "")) from--;
    return {
      ...first,
      from,
      insert: lead + "\n" + ind + first.insert.slice(at),
    };
  }
  /**
   * The change for text typed or pasted at the top level at `at`: exactly there when its line holds no block text (and no block
   * contains the position), else a new root at that place in the list.
   */
  function topLevelChange(at: number, snippet: string): TextChange {
    const roots = liveValue().roots;
    const t = currentText();
    const ls = t.lastIndexOf("\n", at - 1) + 1;
    const le = t.indexOf("\n", at);
    const line = t.slice(ls, le < 0 ? t.length : le);
    if (!line.trim() && !roots.some((r) => r.from < at && at < r.to))
      return { from: at, to: at, insert: snippet };
    const index = roots.filter((r) => r.to <= at).length;
    return ownLineChange(liveValue().prog.slots[0], index, snippet);
  }
  /** Nodes are only good until the next change that rebuilds their root: refuse a stale one (throws). */
  const live = (n: BNode): void => {
    const now = byId(n.id);
    if (!now)
      throw new Error(
        `node ${n.id} (${n.kind}) is no longer in the tree: look it up again after an edit`
      );
    notStale(n, now);
  };
  /** under `detectStale`: the editor's own code passes the nodes of the current state, never one it kept (the public methods give a page's nodes the current ones) */
  const notStale = (n: BNode, now: BNode | null): void => {
    if (now && now !== n && options.detectStale && allowing === 0)
      throw new Error(
        `a stale node: ${n.kind}#${n.id} is not the node of the current state`
      );
  };

  /** the text that stands for a missing part of `slot`: the slot's own (`blank` in its table row), else the table's */
  const blankOf = (slot: Slot | null): string =>
    (slot &&
      table.nodes[slot.owner.rowKey ?? ""]?.slots?.find(
        (q) => q.name === slot.name
      )?.blank) ??
    table.blank ??
    "...";

  /** a hole: a block that is not there (zero width) or is the blank text of where it is */
  const isBlank = (n: BNode): boolean =>
    n.kind === "blank" ||
    (n.slots.length === 0 && n.value === blankOf(slotOfN(n)));
  const indentAt = (pos: number): string => {
    const t = currentText();
    return (
      t
        .slice(t.lastIndexOf("\n", pos - 1) + 1, pos)
        .match(/^[ \t]*/) as RegExpMatchArray
    )[0];
  };
  /**
   * The lines of `text` (after its first) that start inside a string that runs over several lines. They are the string's own text:
   * moving, copying or pasting the block must neither indent nor dedent them (soak seeds 68858, 267164, 510560).
   */
  const literalLines = (text: string): Set<number> => {
    const skip = new Set<number>();
    if (!text.includes("\n")) return skip;
    const lineOf = (pos: number): number => {
      let n = 0;
      for (
        let i = text.indexOf("\n");
        i >= 0 && i < pos;
        i = text.indexOf("\n", i + 1)
      )
        n++;
      return n;
    };
    try {
      for (const root of language.parse(text))
        walk(root, (n) => {
          if (n.kind === "comment") return;
          if (n.slots.length > 0 && n.kind !== "template") return;
          // (a Python statement's range ends with its line break: that one is not inside it)
          const body = text.slice(n.from, n.to).replace(/\s+$/, "");
          const first = lineOf(n.from);
          for (let l = first + 1; l <= first + body.split("\n").length - 1; l++)
            skip.add(l);
        });
    } catch {
      // (text that does not read: all its lines are indented)
    }
    return skip;
  };
  const dedent = (s: string, indent: string, skip?: Set<number>): string =>
    indent
      ? s
          .split("\n")
          .map((l, i) =>
            i > 0 && !skip?.has(i) && l.startsWith(indent)
              ? l.slice(indent.length)
              : l
          )
          .join("\n")
      : s;
  /** `text` with `indent` added to each of its lines after the first that has text, except the lines inside a string (`literalLines`) */
  const reindent = (
    text: string,
    indent: string,
    skip?: Set<number>
  ): string => {
    if (!indent || !text.includes("\n")) return text;
    const lines = skip ?? literalLines(text);
    return text
      .split("\n")
      .map((l, i) => (i > 0 && l !== "" && !lines.has(i) ? indent + l : l))
      .join("\n");
  };
  /** the change that writes `snippet` in place of a node (a missing one, zero-width, also gets its connector and spaces) */
  function replaceChange(node: BNode, snippet: string): TextChange {
    if (node.from !== node.to)
      return { from: node.from, to: node.to, insert: snippet };
    const t = currentText();
    const row =
      parentOfN(node) && table.nodes[keyOfNode(parentOfN(node)!) ?? ""];
    const before = row?.slots?.find(
      (q) => q.name === slotOfN(node)?.name
    )?.before;
    const prev = t[node.from - 1] ?? "";
    const next = t[node.to] ?? "";
    const left = before ?? (prev === "" || /[\s([{]/.test(prev) ? "" : " ");
    const right = next === "" || /[\s)\]};,]/.test(next) ? "" : " ";
    return { from: node.from, to: node.to, insert: left + snippet + right };
  }
  /** bare whitespace: no top-level block has `pos` strictly inside it */
  const isWhitespaceAt = (pos: number): boolean =>
    pos >= 0 &&
    pos <= view.state.doc.length &&
    !liveValue().roots.some((r) => r.from < pos && pos < r.to);
  /** the change that writes `snippet` at a bare-whitespace position, as the old editor's drop on whitespace: exactly there; a line break is added only where text of the same line would run into it (the old editor did not, and glued the blocks together) */
  function atChange(pos: number, snippet: string): TextChange {
    if (!isWhitespaceAt(pos)) throw new Error("not between blocks");
    const t = currentText();
    const before = t.slice(t.lastIndexOf("\n", pos - 1) + 1, pos);
    const eol = t.indexOf("\n", pos);
    const after = t.slice(pos, eol < 0 ? t.length : eol);
    return {
      from: pos,
      to: pos,
      insert:
        (/\S/.test(before) ? "\n" : "") +
        snippet +
        (/\S/.test(after) ? "\n" : ""),
    };
  }
  /** after a template was written by `change`: the leaf at its first hole gets its edit box (and is returned) */
  function openHole(
    change: TextChange,
    snippet: string,
    hole: number
  ): BNode | null {
    const pos =
      change.from + change.insert.indexOf(snippet) + Math.max(hole, 0);
    let found: BNode | null = null;
    for (const r of liveValue().roots) {
      walk(r, (n) => {
        if (
          n.slots.length === 0 &&
          n.from === pos &&
          n.to > n.from &&
          (!found || n.from >= found.from) &&
          !found
        )
          found = n;
      });
    }
    if (found) ed.edit(found);
    return found;
  }
  /** the drawn block that starts at `pos` and is longest (the one written there) */
  /** the last of the outermost blocks (comments aside) that lie wholly inside [from, to): where focus goes after several blocks go in, as in the old editor */
  function lastBlockIn(from: number, to: number): BNode | null {
    const inside = new Set<BNode>();
    for (const r of liveValue().roots)
      if (r.to >= from && r.from <= to)
        walk(r, (n) => {
          if (
            n.from >= from &&
            n.to <= to &&
            n.to > n.from &&
            n.kind !== "comment" &&
            drawn(n)
          )
            inside.add(n);
        });
    let best: BNode | null = null;
    for (const n of inside)
      if (
        !(parentOfN(n) && inside.has(parentOfN(n)!)) &&
        (!best || n.from > best.from)
      )
        best = n;
    return best;
  }
  function blockAt(pos: number, len: number): BNode | null {
    let best: BNode | null = null;
    for (const r of liveValue().roots) {
      if (r.to < pos || r.from > pos + len) continue;
      walk(r, (n) => {
        if (
          n.from === pos &&
          drawn(n) &&
          n.to > n.from &&
          (!best || n.to > best.to)
        )
          best = n;
      });
    }
    return best;
  }

  /**
   * The lists that cannot be empty (`required`) and that all go with `going`: the blank is written where each was, and its blocks (`blanked`)
   * need no other removal
   */
  function emptiedLists(going: BNode[]): {
    changes: TextChange[];
    blanked: Set<BNode>;
  } {
    const changes: TextChange[] = [];
    const blanked = new Set<BNode>();
    for (const slot of new Set(going.map((n) => slotOfN(n)!))) {
      const row = table.nodes[slot.owner.rowKey ?? ""];
      if (!row?.slots?.find((q) => q.name === slot.name)?.required) continue;
      const items = slot.nodes.filter((k) => k.kind !== "comment");
      if (!items.every((k) => going.includes(k))) continue;
      for (const n of items) blanked.add(n);
      changes.push({
        from: items[0].from,
        to: items[items.length - 1].to,
        insert: blankOf(slot),
      });
    }
    return { changes, blanked };
  }

  function dispatchAll(cs: TextChange[]): void {
    stats.edits++;
    view.dispatch({
      changes:
        table.adjustChanges?.(
          currentText(),
          cs.map((c) => ({ ...c, insert: c.insert ?? "" }))
        ) ?? cs,
      annotations: [isolateHistory.of("full")],
      userEvent: "input.block",
    });
  }
  /** changes sorted, and those that overlap made one (two blanks cannot be merged: at most one of two that overlap writes text) */
  function mergeChanges(cs: TextChange[]): TextChange[] {
    const sorted = [...cs].sort((a, b) => a.from - b.from || a.to - b.to);
    const out: TextChange[] = [];
    for (const c of sorted) {
      const last = out[out.length - 1];
      if (last && c.from < last.to) {
        // (only a text that does not parse has blocks that overlap: a blank and a deletion that reaches into it make one change, which
        // writes the blank; two blanks cannot be merged)
        if (last.insert && c.insert)
          throw new Error(
            "two of the blocks overlap: they cannot be changed together"
          );
        if (c.insert) last.insert = c.insert;
        last.to = Math.max(last.to, c.to);
      } else out.push({ ...c });
    }
    return out;
  }
  const sortedNodes = (ns: BNode[]): BNode[] =>
    ns.sort((a, b) => a.from - b.from || a.to - b.to);
  /**
   * where text pasted after (or before) `anchor` goes: the gap of the list that holds it. A block that is not an element of a list
   * (the operator of a call, a condition) has no index to go by: as in the old editor (`findAdjacentDropTargetId`) it is the nearest gap of
   * its PARENT on that side with no other child of the parent between, so after the operator is the first argument; null (refused: "Cannot
   * paste before this node") when there is none. A block inside a slot of pieces (a template string) goes up to the block around it, and further up through blocks that are not list elements.
   */
  function pasteSpot(
    anchor: BNode | null,
    before = false
  ): { slot: Slot; index: number; indent: string } | null {
    let slot = liveValue().prog.slots[0];
    let ref: BNode | null =
      liveValue().roots[liveValue().roots.length - 1] ?? null;
    let index = liveValue().roots.length;
    for (let n: BNode | null = anchor; n; n = parentOfN(n)) {
      if (slotOfN(n) && slotOfN(n)!.kind === "list" && !slotOfN(n)!.pieces) {
        slot = slotOfN(n)!;
        ref = n;
        // (before a block that has a comment is above it, after is below it: the comments go with the block)
        const at = n !== anchor ? n : before ? groupOf(n).nodes[0] : tailOf(n);
        index = slotOfN(n)!.nodes.indexOf(at) + (before ? 0 : 1);
        break;
      }
      if (
        n === anchor &&
        slotOfN(n) &&
        slotOfN(n)!.kind === "one" &&
        parentOfN(n)
      ) {
        const p = parentOfN(n)!;
        const at = p.slots.indexOf(slotOfN(n)!);
        const step = before ? -1 : 1;
        for (let i = at + step; i >= 0 && i < p.slots.length; i += step) {
          const s = p.slots[i];
          if (s.pieces) return null;
          if (s.kind === "list")
            return {
              slot: s,
              index: before ? s.nodes.length : 0,
              indent: indentAt((s.nodes[0] ?? n).from),
            };
          if (s.nodes.length) return null; // (another child of the parent is in between)
        }
        return null;
      }
    }
    return { slot, index, indent: ref ? indentAt(ref.from) : "" };
  }
  /**
   * Text pasted beside a root (the old editor's `OverwriteEdit`, whatever the language): the text goes at the end (or start) of the root, with a
   * line break before it when something other than blanks comes before it on its line, and one after it when something does after it. So
   * `a b` pasted after `a` is `a\nzzz\n b`, and `a` then a line break then `b` takes only `zzz` and its line break after `a`.
   */
  function rootPasteChange(
    anchor: BNode,
    before: boolean,
    snippet: string
  ): TextChange {
    const t = currentText();
    const pos = before ? groupOf(anchor).from : tailOf(anchor).to;
    const ls = t.lastIndexOf("\n", pos - 1) + 1;
    let le = t.indexOf("\n", pos);
    if (le < 0) le = t.length;
    const lead = /\S/.test(t.slice(ls, pos)) ? "\n" : "";
    const trail = /\S/.test(t.slice(pos, le)) ? "\n" : "";
    return { from: pos, to: pos, insert: lead + snippet + trail };
  }

  const recorder = createRecorder(text, options.activityLimit ?? DEFAULT_LIMIT);
  /** are sounds on? (the state's field; the option, before there is a view) */
  const soundOn = (): boolean =>
    view ? view.state.field(soundField) : options.sounds !== false;
  const defaultPlayer: SoundPlayer = browserPlayer();

  /* ---- announcements: a live region beside the editor (the old editor's announcer: assertive, atomic) */
  const said: string[] = [];
  const region = parent.ownerDocument.createElement("div");
  region.className = "blocks-announcer";
  region.setAttribute("aria-live", "assertive");
  region.setAttribute("aria-atomic", "true");
  parent.appendChild(region);
  let sayTimer: ReturnType<typeof setTimeout> | undefined;
  /** an announcement that waits, and goes if anything else is said or the focus moves first ("Use enter to edit" 1.25 s after a literal got focus) */
  let queued: ReturnType<typeof setTimeout> | undefined;
  const unqueue = (): void => {
    if (queued) clearTimeout(queued);
    queued = undefined;
  };
  function sayLater(text: string, ms: number): void {
    unqueue();
    queued = setTimeout(() => {
      queued = undefined;
      say(text);
    }, ms);
  }
  function say(raw: string): void {
    const text = phrase(msg, raw);
    unqueue();
    said.push(text);
    if (said.length > 50) said.shift();
    region.textContent = "";
    if (sayTimer) clearTimeout(sayTimer);
    // (written a moment after it was cleared, as the old editor does, so that the same words twice are announced twice)
    sayTimer = setTimeout(() => {
      region.textContent = text;
    }, 50);
  }

  /** how deep a block is: 1 for a top-level one */
  const levelOf = (n: BNode): number => {
    let c = 0;
    for (let p: BNode | null = n; p && p.kind !== "program"; p = parentOfN(p))
      c++;
    return c;
  };

  let notice: HTMLElement | null = null;
  let lastError: { error: unknown; source: ErrorReport["source"] } | null =
    null;
  function errorReport(error?: unknown): ErrorReport | null {
    const e: typeof lastError =
      error === undefined ? lastError : { error, source: "action" };
    if (!e) return null;
    return {
      format: 1,
      language: table.lang ?? "",
      mode: currentMode(),
      userAgent: parent.ownerDocument.defaultView?.navigator?.userAgent ?? "",
      code: view.state.doc.toString(),
      activity: recorder.export(),
      error: errorOf(e.error),
      source: e.source,
    };
  }
  function reportError(
    error: unknown,
    source: ErrorReport["source"] = "action"
  ): void {
    // (the error is not swallowed: it is written down, as the old editor's log reporter did)
    console.error(error);
    lastError = { error, source };
    if (options.onError) {
      try {
        const r = errorReport();
        if (r) options.onError(error, r);
      } catch (e) {
        console.error(e);
      }
    }
    if (notice?.isConnected) return; // (said once while it is showing)
    const doc = parent.ownerDocument;
    const n = (notice = doc.createElement("div"));
    n.className = "blocks-error-notice";
    n.setAttribute("role", "alert");
    const text = `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
    n.append(text + " ");
    const button = (label: string, fn: () => void): HTMLButtonElement => {
      const b = doc.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", fn);
      return b;
    };
    const close = (): void => n.remove();
    const form = doc.createElement("div");
    form.className = "blocks-error-report";
    form.setAttribute("role", "group");
    form.setAttribute("aria-label", "Report this problem");
    form.hidden = true;
    const area = doc.createElement("textarea");
    area.readOnly = true;
    area.rows = 12;
    area.setAttribute("aria-label", "The report");
    const status = doc.createElement("span");
    status.setAttribute("role", "status");
    form.append(area);
    form.append(
      button("Copy", () => {
        area.select();
        const clip = parent.ownerDocument.defaultView?.navigator?.clipboard;
        const done = (m: string): void => {
          status.textContent = m;
        };
        if (clip?.writeText)
          clip.writeText(area.value).then(
            () => done("Copied"),
            () => done("Select the text and copy it")
          );
        else done("Select the text and copy it");
      })
    );
    if (options.onReport) {
      form.append(
        button("Send", () => {
          const r = errorReport();
          if (!r) return;
          try {
            options.onReport?.(r);
          } catch (e) {
            // (kept open: the person can copy it instead)
            status.textContent = `The report was not sent: ${e instanceof Error ? e.message : String(e)}`;
            return;
          }
          say("Report sent");
          close();
        })
      );
    }
    if (options.reportRepo !== false) {
      form.append(
        button("Open a GitHub issue", () => {
          const r = errorReport();
          if (!r) return;
          const { url, trimmed } = issueUrl(r, options.reportRepo || undefined);
          const clip = parent.ownerDocument.defaultView?.navigator?.clipboard;
          // (a log too long for the link: the whole report goes to the clipboard, to paste over the block)
          if (trimmed && clip?.writeText)
            clip.writeText(reportText(r)).catch(() => undefined);
          parent.ownerDocument.defaultView?.open(url, "_blank", "noopener");
          status.textContent = trimmed
            ? "The issue page is open; the full report is on your clipboard"
            : "The issue page is open: read it and submit it there";
        })
      );
    }
    form.append(button("Close", close), status);
    n.append(
      button("Report this problem", () => {
        // (the report is made when the form opens: it holds the document and the log as they are then)
        area.value = reportText(errorReport() ?? ({} as ErrorReport));
        form.hidden = false;
        area.focus();
      }),
      button("Dismiss", close),
      form
    );
    parent.appendChild(n);
    say(text);
  }
  // errors nobody caught, soon after the editor was used (the old editor's watcher); not swallowed
  let stopWatching: (() => void) | null = null;
  const win = parent.ownerDocument.defaultView;
  if (win && options.watchUncaughtErrors !== false)
    stopWatching = watchUncaught(
      win,
      () => !gone && Date.now() - recorder.lastAt() < RECENT_MS,
      (e, source) => reportError(e, source)
    );

  const done: string[] = [];
  const undone: string[] = [];
  /** the words of an edit, as the old editor says them: "inserted x", "changed x", "deleted x" (one for each change, joined by "and") */
  function describeChange(t: Transaction, before: EditorState): string {
    const out: string[] = [];
    const short = (x: string): string => {
      const w = x.replace(/\s+/g, " ").replace(/^[,;\s]+|[,;\s]+$/g, "");
      return w.length > 40 ? w.slice(0, 39) + "..." : w;
    };
    t.changes.iterChanges((fa, ta, _fb, _tb, ins) => {
      const gone = before.doc.sliceString(fa, ta);
      const put = ins.toString();
      if (!short(put)) out.push(msg.deleted(short(gone)));
      else
        out.push(
          short(gone) ? msg.changed(short(put)) : msg.inserted(short(put))
        );
    });
    return out.slice(0, 3).join(msg.and);
  }
  /** what a node is, for counting: the table's label of its row (an unparsed piece is "unparsed text"; a kind with no row is its own name) */
  const kindOf = (n: BNode): Kind => {
    const row = table.nodes[keyOfNode(n) ?? ""];
    return {
      type: keyOfNode(n) ?? n.kind,
      label:
        n.kind === "error"
          ? (table.words?.unparsed ?? "unparsed text")
          : (row?.label ?? n.kind),
      orphan: n.kind === "comment",
    };
  };
  /** "At the top level, this program contains 2 definitions and 1 call.", or null when there is nothing but comments; the comments never count */
  const programSummary = (): string | null =>
    summarizeProgram(liveValue().roots.map(kindOf), {}, msg);
  /** the first time the program is drawn as blocks: say it (once: after that the person knows their way around) */
  let summarized = false;
  function summarize(): void {
    if (summarized) return;
    const s = programSummary();
    if (!s) return;
    summarized = true;
    say(s);
  }

  /* ---- the mode */

  /** why the text cannot be drawn as blocks: the first parse error, in the parser's words; null when the whole text parses */
  function modeProblem(): string | null {
    const st = view.state.field(field);
    const text = view.state.doc.toString();
    const bad = errorsIn(st.roots, 0, text.length);
    if (bad.length) return explainError(table, text, bad[0]);
    if (st.errs.length) {
      const [from, to] = st.errs[0];
      return to >= text.trimEnd().length
        ? END_MESSAGE
        : `Unexpected text at ${place(text, from)}`;
    }
    return null;
  }
  /** forget the undo and redo history: the history extension is dropped and put back, which makes its field new */
  function clearHistory(): void {
    if (gone) return;
    view.dispatch({ effects: historyComp.reconfigure([]) });
    view.dispatch({ effects: historyComp.reconfigure(history()) });
  }
  const focusedBlock = (): BNode | null => {
    const active = view.dom.ownerDocument.activeElement;
    if (!active || !view.contentDOM.contains(active)) return null;
    return renderer.nodeOf(active);
  };
  function switchMode(to: Mode): string | null {
    const from = currentMode();
    if (from === to) return null;
    if (gone) return null;
    const on = to === "blocks";
    // (only blocks needs a program that parses; structured does not in stage A)
    if (on) {
      const why = modeProblem();
      if (why) return why;
    }
    // (what must survive the switch: the block that has the focus, where the text is scrolled to)
    const had = focusedBlock();
    const inEditor = view.contentDOM.contains(
      view.contentDOM.ownerDocument.activeElement
    );
    const editedAsText = !on
      ? false
      : !!view.state.field(modeField).entryDoc &&
        !view.state.field(modeField).entryDoc?.eq(view.state.doc);
    done.length = 0;
    undone.length = 0;
    view.dispatch({
      effects: [
        view.scrollSnapshot(),
        setMode.of(to),
        compartment.reconfigure(extensionOf(to)),
      ],
      // (a block that had the focus: the text cursor goes to its start)
      selection: !on && had ? EditorSelection.cursor(had.from) : undefined,
    });
    if (on && editedAsText) clearHistory();
    // (the mode changes the lines' heights; a measure that follows without an update that says so leaves the gutter on the old ones)
    gutterRepairs = 0;
    remeasureHeights();
    checkGutterLater();
    // (edits made as text may have brought a comment next to a block that stayed drawn)
    if (on) renderer.refreshComments(true);
    if (inEditor && !on) view.focus();
    sayLater(
      `${on ? "Block" : to === "structured" ? "Structured" : "Text"} Mode Enabled`,
      500
    );
    if (on) summarize();
    for (const fn of [...modeListeners]) fn(currentMode());
    return null;
  }
  function extensionOf(m: Mode): Extension {
    return m === "blocks"
      ? blockExtension
      : m === "structured"
        ? [
            structuredExtension,
            structuredPresentation,
            structuredEditing,
            structuredEditing2,
          ]
        : [];
  }
  const asMode = (m: Mode | boolean): Mode =>
    m === true ? "blocks" : m === false ? "text" : m;

  // (the members of the view are added by `forwardView`, once the view exists)
  const ed: Omit<EditorInternals, keyof ViewSurface> = {
    get view() {
      return view;
    },
    doc,
    language,
    renderer,
    options,
    reconfigure: (extensions) =>
      view.dispatch({ effects: userComp.reconfigure(extensions) }),
    lastError: null,
    roots: () => liveValue().roots,
    parentOfNode: parentOfN,
    slotOfNode: slotOfN,
    insertText(slot, index, snippet) {
      live(slot.owner);
      dispatch(ownLineChange(slot, index, snippet));
    },
    insertAt(at, snippet) {
      const c = topLevelChange(at, snippet);
      const off = c.insert.indexOf(snippet);
      dispatch(c);
      const from = c.from + Math.max(off, 0);
      return { from, to: from + snippet.length };
    },
    refuseAt(at, snippet) {
      try {
        return refusal(language, currentText(), topLevelChange(at, snippet));
      } catch {
        return null;
      }
    },
    topLevelInput: null,
    flushTopLevel() {
      const q = held;
      held = null;
      q?.();
    },
    pendingHost(pos) {
      const el = view.dom.ownerDocument.createElement("span");
      el.className = "blocks-pending";
      view.dispatch({ effects: setPending.of({ pos, el }) });
      return el;
    },
    // (the pending field is a part of the block extension: in text mode it is not in the state, and a box that the switch removed is closing)
    clearPending() {
      // (the box is taken out of the page by an update that has just removed its widget; Chromium sends its blur while the update is
      // still going on, and CodeMirror does not take a dispatch then: it is made when the update is over)
      if ((view as unknown as { updateState: number }).updateState !== 0) {
        queueMicrotask(() => {
          if (!gone) ed.clearPending();
        });
        return;
      }
      if ((view.state.field(pendingField, false)?.size ?? 0) > 0)
        view.dispatch({ effects: setPending.of(null) });
    },
    pendingAt() {
      const it = view.state.field(pendingField, false)?.iter();
      return it?.value ? it.from : null;
    },
    refuseInsert(slot, index, snippet) {
      try {
        live(slot.owner);
        return refusal(
          language,
          currentText(),
          changeFor(slot, index, snippet)
        );
      } catch {
        return null; // (the edit itself reports what is wrong)
      }
    },
    refusePaste(anchor, texts, before, over, through) {
      let got = null as TextChange | null;
      dry = (c) => (got = c);
      try {
        if (over) ed.replaceWithTexts(anchor, texts, through);
        else ed.pasteTexts(anchor, texts, before);
      } catch (e) {
        if (e !== DRY) throw e;
      } finally {
        dry = null;
      }
      return got ? refusal(language, currentText(), got) : null;
    },
    refuseReplace(node, snippet) {
      try {
        live(node);
        return refusal(language, currentText(), replaceChange(node, snippet));
      } catch {
        return null;
      }
    },
    templates: () =>
      Object.entries(table.templates ?? {}).map(([name, t]) => ({
        name,
        kind: t.kind,
        stmt: !!t.stmt,
      })),
    insertTemplate(name, anchor) {
      const t = table.templates?.[name];
      if (!t) throw new Error(`no template ${name}`);
      if (anchor) live(anchor);
      const takes = (sl: Slot) =>
        sl.kind === "list" &&
        !sl.pieces &&
        (!t.stmt ||
          !table.statementSlots ||
          table.statementSlots.includes(sl.name));
      let slot = liveValue().prog.slots[0];
      let ref: BNode | null =
        liveValue().roots[liveValue().roots.length - 1] ?? null;
      let index = liveValue().roots.length;
      for (let n: BNode | null = anchor ?? null; n; n = parentOfN(n)) {
        if (slotOfN(n) && takes(slotOfN(n)!)) {
          slot = slotOfN(n)!;
          ref = n;
          index = slotOfN(n)!.nodes.indexOf(n) + 1;
          break;
        }
      }
      const text = currentText();
      const indent = ref
        ? (
            text
              .slice(text.lastIndexOf("\n", ref.from - 1) + 1, ref.from)
              .match(/^[ \t]*/) as RegExpMatchArray
          )[0]
        : "";
      const f = fillTemplate(table, name, indent);
      const asStatement =
        !t.stmt && !!table.statementSlots?.includes(slot.name);
      const snippet =
        f.text + (asStatement ? (table.statementSuffix ?? "") : "");
      const change = changeFor(slot, index, snippet);
      dispatch(change);
      return openHole(change, snippet, f.hole);
    },
    insertTemplateAt(name, target) {
      const t = table.templates?.[name];
      if (!t) throw new Error(`no template ${name}`);
      let change: TextChange;
      let snippet: string;
      let hole: number;
      if ("at" in target) {
        const f = fillTemplate(table, name, "");
        snippet = f.text;
        hole = f.hole;
        change = atChange(target.at, snippet);
      } else if ("blank" in target) {
        live(target.blank);
        // (a template replaces a hole or a value (a literal), as in the old editor, where only those are drop targets: not a compound block; a statement goes only where statements do)
        if (
          !isBlank(target.blank) &&
          (target.blank.slots.length > 0 || target.blank.kind === "comment")
        )
          throw new Error("a template replaces only a value or a hole");
        if (
          !isBlank(target.blank) &&
          t.stmt &&
          table.statementSlots &&
          !(
            slotOfN(target.blank) &&
            table.statementSlots.includes(slotOfN(target.blank)!.name)
          )
        )
          throw new Error("a statement does not go there");
        const f = fillTemplate(table, name, indentAt(target.blank.from));
        snippet = f.text;
        hole = f.hole;
        change = replaceChange(target.blank, snippet);
      } else {
        const { slot, index } = target;
        live(slot.owner);
        if (slot.pieces)
          throw new Error(
            `nothing can be inserted into the ${slot.name} of a ${slot.owner.kind}`
          );
        if (slot.kind !== "list")
          throw new Error("a block goes into a list, or onto a hole");
        if (
          t.stmt &&
          table.statementSlots &&
          !table.statementSlots.includes(slot.name)
        )
          throw new Error("a statement does not go there");
        const ref = slot.nodes[Math.min(index, slot.nodes.length - 1)] ?? null;
        const f = fillTemplate(table, name, ref ? indentAt(ref.from) : "");
        const asStatement =
          !t.stmt && !!table.statementSlots?.includes(slot.name);
        snippet = f.text + (asStatement ? (table.statementSuffix ?? "") : "");
        hole = f.hole;
        change = changeFor(slot, index, snippet);
      }
      dispatch(change);
      return openHole(change, snippet, hole);
    },
    isWhitespaceAt,
    beginTemplateDrag: (e, name) => interaction.beginTemplateDrag(e, name),
    edit: (node, typed) => interaction.edit(node, typed),
    latest: (x) => x,
    lastFocused: () => (lastId !== null ? byId(lastId) : null),
    focusEditor() {
      const n =
        ed.lastFocused() ??
        liveValue().roots.find((r) => r.kind !== "error") ??
        null;
      if (n) ed.focusDrawn(n);
      // (a block that is not drawn cannot take the focus: the text takes it, so that the keys go somewhere)
      if (!view.contentDOM.contains(view.root.activeElement)) view.focus();
    },
    removeNode(node) {
      ed.removeNodes([node]);
    },
    removeNodes(nodes, withComments = false) {
      if (!nodes.length) return;
      for (const n of nodes) {
        live(n);
        if (!slotOfN(n)) throw new Error("not removable");
      }
      if (withComments) {
        // (cut takes the comment that goes with a block; delete leaves it, as the old editor does)
        const more = nodes
          .flatMap((n) => commentsOf(n))
          .filter((c) => !nodes.includes(c));
        nodes = [...nodes, ...new Set(more)];
      }
      const sorted = [...nodes].sort((x, y) => x.from - y.from || x.to - y.to);
      const node = sorted.find((n) => slotOfN(n)) as BNode;
      // where focus should go afterwards, if it is on a node (or inside one): the node now at the place of the first
      const f = isBlockMode() ? ed.focusedNode() : null; // (in text mode no block has the focus; the reader throws)
      let inside = currentMode() === "structured"; // (structured mode: the selection is the nodes, the caret goes to their neighbour)
      for (let c: BNode | null = f; c; c = parentOfN(c))
        if (sorted.includes(c)) inside = true;
      const place = placeOf(node);
      const t = currentText();
      const inList = (n: BNode): boolean =>
        !!slotOfN(n) && slotOfN(n)!.kind !== "one" && !slotOfN(n)!.pieces;
      const emptied = emptiedLists(sorted.filter(inList));
      const cs: TextChange[] = [
        ...emptied.changes,
        ...sorted
          .filter((n) => !inList(n))
          .map((n): TextChange =>
            !slotOfN(n)
              ? strayRemoval(n)
              : { from: n.from, to: n.to, insert: blankOf(slotOfN(n)) }
          ),
        ...removeChanges(
          sorted.filter((n) => inList(n) && !emptied.blanked.has(n)),
          t
        ),
      ];
      holdFocus = inside;
      // (the old editor beeps when a delete leaves a hole where a block has to be)
      const leaves =
        emptied.blanked.size > 0 ||
        sorted.some(
          (n) =>
            slotOfN(n) && (slotOfN(n)!.kind === "one" || slotOfN(n)!.pieces)
        );
      try {
        dispatchAll(mergeChanges(cs));
        if (leaves) ed.sound("beep", "left-blank");
      } finally {
        holdFocus = false;
      }
      if (!inside) return;
      if (currentMode() === "structured") {
        // (the neighbour at the place of the first removed node, as a caret at its start; an ancestor of the place is not a neighbour)
        const at = view.state.selection.main.head;
        const near = resolvePlace(place).node;
        if (
          near &&
          near.kind !== "program" &&
          !(near.from < at && at < near.to)
        )
          view.dispatch({
            selection: { anchor: near.from },
            scrollIntoView: true,
          });
        return;
      }
      const target = nearestDrawn(resolvePlace(place).node);
      if (target && target.kind !== "program") ed.focusDrawn(target);
    },
    get search() {
      return interaction.search;
    },
    act: (action, target, detail, fn, skip) =>
      recorder.act(action, target ? logTarget(target) : null, detail, fn, skip),
    activityLog: () => recorder.entries(),
    clearActivityLog: () => recorder.clear(view.state.doc.toString()),
    exportActivity: () => recorder.export(),
    said,
    say,
    msg,
    summarizeProgram: programSummary,
    describeKinds: (nodes) => describeKinds(nodes.map(kindOf), {}, msg),
    sayProgramSummary() {
      const s = programSummary();
      if (s) say(s);
      return !!s;
    },
    readAncestors(node) {
      const parts = [ed.language.describe(node)];
      for (let p = parentOfN(node); p && p.kind !== "program"; p = parentOfN(p))
        parts.push(msg.atLevel(ed.language.describe(p), levelOf(p)));
      return parts.length > 1 ? parts.join(msg.inside) : null;
    },
    readChildren(node) {
      const c = node.slots
        .flatMap((s) => s.nodes)
        .filter((k) => k.kind !== "comment")
        .map((k) => ed.language.describe(k));
      return c.length ? c.join(", ") : msg.noChildren;
    },
    summarizeBlock: (node) =>
      msg.atLevel(ed.language.describe(node), levelOf(node)),
    reportError,
    errorReport,
    sound(name, event) {
      if (soundOn()) (options.playSound ?? defaultPlayer)(name, event); // (the option is read each time: a page may set it later)
    },
    locale: () => localeCode,
    locales: () => localeList.map((l) => ({ ...l })),
    setLocale(code) {
      if (gone || !localeList.some((l) => l.code === code)) return false;
      if (code === localeCode) return true;
      localeCode = code;
      const fresh = tableIn(code);
      table.nodes = fresh.nodes;
      table.words = fresh.words;
      table.messages = fresh.messages;
      table.explain = fresh.explain;
      for (const k of Object.keys(msg)) delete (msg as never)[k];
      Object.assign(msg, messagesOf(table.messages));
      // (what a screen reader says of each drawn block is the language's words: said again)
      renderer.relabelAll();
      if (isBlockMode()) summarize();
      return true;
    },
    setSounds(on) {
      if (on !== soundOn())
        view.update([view.state.update({ effects: setSoundsOn.of(on) })]);
    },
    soundsOn: () => soundOn(),
    selection: () => sortedNodes(renderer.selected()),
    selectedBlocks() {
      const sel = new Set(renderer.selected());
      return sortedNodes(
        [...sel].filter((n) => {
          for (let p = parentOfN(n); p; p = parentOfN(p))
            if (sel.has(p)) return false;
          return true;
        })
      );
    },
    toggleSelect(node) {
      live(node);
      const sel = renderer.selected();
      const inside = (n: BNode, anc: BNode): boolean => {
        for (let p: BNode | null = n; p; p = parentOfN(p))
          if (p === anc) return true;
        return false;
      };
      const all = (n: BNode): BNode[] => {
        const o: BNode[] = [];
        walk(n, (m) => o.push(m));
        return o.filter((m) => m.kind !== "error");
      };
      if (renderer.isSelected(node)) {
        // unselect it, what is inside it, and its ancestors
        const up: BNode[] = [];
        for (let p = parentOfN(node); p; p = parentOfN(p)) up.push(p);
        renderer.setSelectedMany([...all(node), ...up], false);
        return "unselected";
      }
      if (sel.some((m) => inside(node, m))) {
        say("This node already has a selected ancestor");
        return "refused";
      }
      renderer.setSelectedMany(
        sel.filter((m) => inside(m, node)),
        false
      );
      renderer.setSelectedMany(all(node), true);
      return "selected";
    },
    commentOf: (n) => commentOf(n),
    isAttachedComment: (n) => isAttached(n),
    remeasureHeights,
    commentHost(n) {
      if (commentOf(n)) return n; // (a block that has a comment already is where it is edited, wherever it stands on its line)
      let c = n;
      for (;;) {
        while (
          parentOfN(c) &&
          parentOfN(c)!.kind !== "program" &&
          parentOfN(c)!.from === c.from
        )
          c = parentOfN(c)!;
        const lineStart = curText().lastIndexOf("\n", c.from - 1) + 1;
        if (
          /^[ \t]*$/.test(curText().slice(lineStart, c.from)) ||
          !parentOfN(c) ||
          parentOfN(c)!.kind === "program"
        )
          return c;
        c = parentOfN(c)!;
      }
    },
    setComment(node, words) {
      live(node);
      if (table.noComments) return ed.say(ed.msg.noComments);
      // (a comment block is its own comment: the shortcut edits it, and emptying the box removes it)
      const host = node.kind === "comment" ? node : ed.commentHost(node);
      const c = node.kind === "comment" ? node : commentOf(host);
      let t = words.replace(/\s+/g, " ").trim();
      // (a language with block comments only writes them around the words)
      const around = table.lineComment ? undefined : table.syntax?.blockComment;
      const prefix = table.lineComment ?? around?.[0] ?? "#";
      const written = (w: string): string =>
        around ? `${around[0]} ${w} ${around[1]}` : `${prefix} ${w}`;
      // (and words may not close the comment early)
      if (around) while (t.includes(around[1])) t = t.replace(around[1], "");
      if (c) {
        if (!t) {
          if (slotOfN(c)) ed.removeNode(c);
          else dispatch(strayRemoval(c));
          return;
        }
        const raw = curText().slice(c.from, c.to);
        const block =
          !around && raw.startsWith(prefix)
            ? null
            : around && raw.startsWith(around[0])
              ? around
              : [raw.slice(0, 2), raw.slice(-2)];
        const next = block ? `${block[0]} ${t} ${block[1]}` : written(t);
        if (next !== raw) dispatch({ from: c.from, to: c.to, insert: next });
        return;
      }
      if (!t) return;
      const lineStart = curText().lastIndexOf("\n", host.from - 1) + 1;
      const indent = (
        curText()
          .slice(lineStart, host.from)
          .match(/^[ \t]*/) as RegExpMatchArray
      )[0];
      dispatch({
        from: host.from,
        to: host.from,
        insert: `${written(t)}\n${indent}`,
      });
    },
    collapse(node, on) {
      if (!foldable(node)) return;
      renderer.setCollapsed(node, on);
      remeasureHeights();
      // focus inside what is now hidden goes to the block that holds it
      const f = isBlockMode() ? ed.focusedNode() : null; // (in text mode no block has the focus; the reader throws)
      if (on && f && f !== node) {
        // (found first, then focused: moving the focus can close an edit box, whose text is written, and the parents of `f` are then old ones)
        let inside = false;
        for (let c = parentOfN(f); c; c = parentOfN(c))
          if (c.id === node.id) inside = true;
        if (inside) ed.focusDrawn(node);
      }
    },
    collapseAll(on) {
      // (one change for every block: the loop below finds them set already)
      const every: BNode[] = [];
      for (const r of liveValue().roots)
        walk(r, (n) => {
          if (foldable(n)) every.push(n);
        });
      // (the focus goes to the block that holds the focused one once it is hidden: the outermost foldable block around it, or itself. Not to
      // every root in turn, which ended on the last one, far from where the user was: the scroll that followed took the focus away in WebKit)
      const f = on && isBlockMode() ? ed.focusedNode() : null;
      let holder: BNode | null = null;
      for (let c: BNode | null = f; c; c = parentOfN(c))
        if (foldable(c)) holder = c;
      // (the roots whose height this changes: those that hold a block whose collapse changes)
      const changed = new Set<number>();
      for (const n of every)
        if (renderer.isCollapsed(n) !== on) {
          // (up to the root: the program above it is no root)
          let r: BNode | null = n;
          while (r && !isTop(r)) r = parentOfN(r);
          if (r) changed.add(r.id);
        }
      renderer.setCollapsedMany(every, on);
      heights.seed(
        liveValue().roots.filter((r) => changed.has(r.id)),
        holder
      );
      remeasureHeights();
      const h = holder ? byId(holder.id) : null;
      if (h) ed.focusDrawn(h);
    },
    collapseRoot(root, on) {
      const many: BNode[] = [];
      walk(root, (n) => {
        if (foldable(n)) many.push(n);
      });
      renderer.setCollapsedMany(many, on);
      heights.seed([root], root);
      remeasureHeights();
      const f = isBlockMode() ? ed.focusedNode() : null; // (in text mode no block has the focus; the reader throws)
      if (on && f) ed.focusDrawn(root);
    },
    clearSelection() {
      renderer.replaceSelection([]);
    },
    // (a comment that is listed with its block is in the block's text already)
    copyTexts: (nodes) =>
      nodes
        .filter(
          (n) =>
            !(
              n.kind === "comment" &&
              nodes.some((m) => m !== n && ownerOf(n) === m)
            )
        )
        .map((n) => ed.copyText(n, true)),
    pasteTexts(anchor, texts, before) {
      if (texts.length === 1) return ed.pasteText(anchor, texts[0], before);
      if (anchor) live(anchor);
      if (anchor && isBlank(anchor)) throw new Error("a hole takes one block");
      const where = pasteSpot(anchor, before);
      if (!where) throw new Error("no place for it beside this block");
      const joined = joinItems(
        table,
        currentText(),
        where.slot,
        texts.map((x) => reindent(x, where.indent))
      );
      const change =
        anchor && isTop(anchor)
          ? rootPasteChange(anchor, !!before, joined)
          : changeFor(where.slot, where.index, joined);
      dispatch(change);
      const found =
        lastBlockIn(change.from, change.from + change.insert.length) ??
        blockAt(
          change.from + change.insert.indexOf(texts[0].split("\n")[0]),
          texts[0].length
        );
      return found ? focusFound(found) : found;
    },
    replaceWithTexts(node, texts, through) {
      live(node);
      if (through) live(through);
      const slot = slotOfN(node);
      if (!slot || node.kind === "error" || !texts.length)
        throw new Error("nothing to replace");
      if (texts.length > 1 && (slot.kind !== "list" || slot.pieces))
        throw new Error("a place for one block takes one block");
      const c = commentOf(node);
      const from = Math.min(node.from, c ? c.from : node.from);
      const to = Math.max(
        node.to,
        c ? c.to : node.to,
        ...(through ? [through, ...commentsOf(through)].map((x) => x.to) : [0])
      );
      const ind = indentAt(node.from);
      const snippet = joinItems(
        table,
        currentText(),
        slot,
        texts.map((x) => reindent(x, ind))
      );
      let change: TextChange;
      if (isBlank(node) && !c && !through)
        change = replaceChange(node, snippet);
      else {
        // (what the old range ended with, a Python statement's newline, stays)
        const tail = (
          view.state.doc.sliceString(from, to).match(/\s*$/) as RegExpMatchArray
        )[0];
        change = { from, to, insert: snippet.replace(/\s+$/, "") + tail };
      }
      dispatch(change);
      let found = blockAt(
        change.from + change.insert.indexOf(texts[0].split("\n")[0]),
        texts[0].length
      );
      if (texts.length > 1)
        found =
          lastBlockIn(change.from, change.from + change.insert.length) ?? found;
      else if (
        found &&
        found.kind === "comment" &&
        slotOfN(found) &&
        found.to - found.from < texts[0].length
      )
        found =
          slotOfN(found)!.nodes[slotOfN(found)!.nodes.indexOf(found) + 1] ??
          found;
      return found ? focusFound(found) : found;
    },
    replaceText(node, snippet) {
      live(node);
      dispatch(replaceChange(node, snippet));
    },
    isBlank,
    reindentText: (text, indent) => reindent(text, indent),
    copyText(node, withComment = false) {
      live(node);
      const raw = view.state.doc.sliceString(node.from, node.to);
      const own = dedent(raw, indentAt(node.from), literalLines(raw)).replace(
        /\s+$/,
        ""
      );
      if (!withComment) return own;
      // (the comments go first, trailing ones too, as the old editor copies them)
      return [...commentsOf(node), node]
        .map((c) =>
          c === node
            ? own
            : dedent(
                view.state.doc.sliceString(c.from, c.to),
                indentAt(c.from)
              ).replace(/\s+$/, "")
        )
        .join("\n");
    },
    pasteText(anchor, text, before) {
      if (anchor) live(anchor);
      if (anchor && isBlank(anchor)) {
        const c = replaceChange(anchor, reindent(text, indentAt(anchor.from)));
        dispatch(c);
        const at = c.from + c.insert.indexOf(text.split("\n")[0]);
        const found =
          lastBlockIn(c.from, c.from + c.insert.length) ??
          blockAt(at, c.insert.length);
        return found ? focusFound(found) : found;
      }
      const where = pasteSpot(anchor, before);
      if (!where) throw new Error("no place for it beside this block");
      const snippet = reindent(text, where.indent);
      const change =
        anchor && isTop(anchor)
          ? rootPasteChange(anchor, !!before, snippet)
          : changeFor(where.slot, where.index, snippet);
      dispatch(change);
      let found =
        lastBlockIn(change.from, change.from + change.insert.length) ??
        blockAt(change.from + change.insert.indexOf(snippet), snippet.length);
      // (a block that was copied with its comment: the focus goes to the block, not to the comment line above it)
      if (
        found &&
        found.kind === "comment" &&
        slotOfN(found) &&
        found.to - found.from < snippet.length
      )
        found =
          slotOfN(found)!.nodes[slotOfN(found)!.nodes.indexOf(found) + 1] ??
          found;
      return found ? focusFound(found) : found;
    },
    moveNode(node, target) {
      ed.moveNodes([node], target);
    },
    moveNodes(nodes, target, closeLine = false) {
      for (const n of nodes) {
        live(n);
        if (!slotOfN(n)) throw new Error("not movable");
      }
      if (!nodes.length) return;
      const sorted = [...nodes].sort((x, y) => x.from - y.from || x.to - y.to);
      const node = sorted[0];
      const dest =
        "at" in target
          ? null
          : "blank" in target
            ? target.blank
            : target.slot.owner;
      if (dest) {
        live(dest);
        for (const n of sorted)
          for (let c: BNode | null = dest; c; c = parentOfN(c))
            if (c === n) throw new Error("a block cannot go inside itself");
      }
      if (sorted.length > 1 && "blank" in target)
        throw new Error("a hole takes one block");
      if (sorted.length === 1) {
        const i = slotOfN(node)!.nodes.indexOf(node);
        if (
          "slot" in target &&
          target.slot === slotOfN(node) &&
          (target.index === i || target.index === i + 1)
        )
          return; // where it is
        if ("blank" in target && target.blank === node) return;
      }
      const t = currentText();
      // (a comment directly above a block goes with it, as in the old editor; into a gap only)
      const moved = [...sorted];
      if (!("blank" in target))
        for (const n of sorted) {
          for (const c of commentsOf(n))
            if (slotOfN(c) && !moved.includes(c)) moved.push(c);
        }
      moved.sort((x, y) => x.from - y.from || x.to - y.to);
      // (a comment is moved as it is written: the lines inside a block comment are its text, and are not dedented or indented again. Seed 17602141)
      // (and neither are the lines inside a string that runs over lines: they are the string's text)
      const inside = moved.map((n) =>
        n.kind === "comment"
          ? new Set<number>()
          : literalLines(t.slice(n.from, n.to))
      );
      const snippets = moved.map((n, i) =>
        (n.kind === "comment"
          ? t.slice(n.from, n.to)
          : dedent(t.slice(n.from, n.to), indentAt(n.from), inside[i])
        ).replace(/\s+$/, "")
      );
      const inList = (n: BNode): boolean =>
        slotOfN(n)!.kind !== "one" && !slotOfN(n)!.pieces;
      // (the comment after a block on its line goes after it on that line)
      const glue = (i: number): string | null =>
        moved[i + 1] &&
        moved[i + 1].kind === "comment" &&
        ownerOf(moved[i + 1]) === moved[i] &&
        moved[i + 1].from >= moved[i].to &&
        !t.slice(moved[i].to, moved[i + 1].from).includes("\n") &&
        // (a Python statement owns its line break: a comment right after it is on the next line)
        !t.slice(moved[i].from, moved[i].to).endsWith("\n")
          ? " "
          : null;
      const emptied = emptiedLists(moved.filter(inList));
      const gone0 = mergeChanges([
        ...moved
          .filter((n) => !inList(n))
          .map((n): TextChange => ({
            from: n.from,
            to: n.to,
            insert: blankOf(slotOfN(n)),
          })),
        ...emptied.changes,
        ...removeChanges(
          moved.filter((n) => inList(n) && !emptied.blanked.has(n)),
          t
        ),
      ]);
      // (a move is not a delete: a block that was alone on its line takes the line with it, and no blank line is left where it was. A
      // delete keeps the line, as the old editor does. A last line with no break after it takes the break before it)
      const gone = gone0.map((g): TextChange => {
        if (!closeLine || g.insert !== "") return g;
        let from = g.from;
        let to = g.to;
        while (from > 0 && (t[from - 1] === " " || t[from - 1] === "\t"))
          from--;
        if (from > 0 && t[from - 1] !== "\n") return g;
        // (a Python statement owns its line break: the range ends after it)
        if (t[to - 1] !== "\n") {
          while (to < t.length && (t[to] === " " || t[to] === "\t")) to++;
          if (to < t.length && t[to] !== "\n" && t[to] !== "\r") return g;
          if (t[to] === "\r") to++;
          if (t[to] === "\n") to++;
          else if (from > 0) from--;
        }
        return { ...g, from, to };
      });
      let put: TextChange;
      if ("at" in target) put = atChange(target.at, snippets.join("\n"));
      else if ("blank" in target)
        put = replaceChange(
          target.blank,
          reindent(snippets[0], indentAt(target.blank.from), inside[0])
        );
      else {
        const sl = target.slot;
        const ref =
          sl.nodes[Math.min(target.index, sl.nodes.length - 1)] ?? null;
        const ind = ref ? indentAt(ref.from) : "";
        const sep = separatorFor(table, t, sl);
        // (a comment that goes with the block is written with it: a line comment above a block goes on its line, one after it on its
        // line stays there unless it would swallow what follows, and then it goes on a line of its own above the block: ownLineChange)
        const own = (i: number): boolean =>
          isLineComment(t.slice(moved[i].from, moved[i].to));
        const build = (
          above: Set<number>
        ): { text: string; ends: number[]; firstOwnLine: boolean } => {
          const parts: string[] = [];
          const joins: string[] = [];
          const ownLine: boolean[] = [];
          const partOf: number[] = [];
          for (let i = 0; i < moved.length; i++) {
            const x =
              moved[i].kind === "comment"
                ? snippets[i]
                : reindent(snippets[i], ind, inside[i]);
            if (above.has(i)) {
              // (the comment, a line break, the indentation, the block it came after)
              const k = parts.length - 1;
              parts[k] = x + "\n" + ind + parts[k];
              ownLine[k] = true;
              partOf[i] = k;
              continue;
            }
            const startsLine =
              own(i) && !!moved[i + 1] && ownerOf(moved[i]) === moved[i + 1];
            const join =
              i === 0
                ? ""
                : glue(i - 1) !== null
                  ? " "
                  : moved[i - 1].kind === "comment" &&
                      ownerOf(moved[i - 1]) === moved[i] &&
                      own(i - 1) &&
                      !sep.includes("\n")
                    ? "\n" + ind
                    : sep;
            // (a comment that starts a line: after another block on its line it would go with that block)
            joins.push(
              startsLine && i > 0 && !join.includes("\n")
                ? join.replace(/[ \t]+$/, "") + "\n" + ind
                : join
            );
            ownLine.push(startsLine);
            parts.push(
              x +
                // (a comment block of its own keeps a blank line after it, or it would go with the block below)
                (moved[i].kind === "comment" &&
                !moved.includes(ownerOf(moved[i]) as BNode) &&
                sep.includes("\n")
                  ? "\n"
                  : "")
            );
            partOf[i] = parts.length - 1;
          }
          let text = "";
          const partEnd: number[] = [];
          parts.forEach((x, k) => {
            // (what the block before needs to stay apart from this one)
            if (k) text += terminatorOf(table, sl, parts[k - 1]);
            text += joins[k] + x;
            partEnd.push(text.length);
          });
          return {
            text,
            ends: partOf.map((k) => partEnd[k]),
            firstOwnLine: !!ownLine[0],
          };
        };
        let above = new Set<number>();
        let r = build(above);
        let c = changeFor(sl, target.index, r.text);
        const swallowed = (): number[] => {
          const off = c.insert.indexOf(r.text);
          const out: number[] = [];
          for (let i = 1; i < moved.length; i++)
            if (
              glue(i - 1) !== null &&
              own(i) &&
              !above.has(i) &&
              off >= 0 &&
              (c.insert.slice(off + r.ends[i]) + t.slice(c.to))
                .split("\n")[0]
                .trim()
            )
              out.push(i);
          return out;
        };
        const bad = swallowed();
        if (bad.length) {
          above = new Set(bad);
          r = build(above);
          c = changeFor(sl, target.index, r.text);
        }
        if (r.firstOwnLine) {
          const at = c.insert.indexOf(r.text);
          const prefix = lineBefore(t.slice(0, c.from) + c.insert.slice(0, at));
          if (prefix.trim()) {
            // (no space is left at the end of the line before the comment)
            let from = c.from;
            if (at === 0) while (/[ \t]/.test(t[from - 1] ?? "")) from--;
            c = {
              ...c,
              from,
              insert:
                c.insert.slice(0, at).replace(/[ \t]+$/, "") +
                "\n" +
                ind +
                c.insert.slice(at),
            };
          }
        }
        put = c;
      }
      // (put at the start of a line, with text after it on that line: the last statement of a block owns its line break, and it came after the
      // new text; the new text then needs its own, or it is glued to what follows: `True` + `x = 2`. Seed 11502841)
      if (
        put.from === put.to &&
        put.from > 0 &&
        t[put.from - 1] === "\n" &&
        put.insert &&
        !put.insert.endsWith("\n") &&
        !/^[ \t]*(\n|$)/.test(t.slice(put.from))
      )
        put = { ...put, insert: put.insert + "\n" };
      // (put right after a word, or right before one, with no space between: the two would read as one atom, `(def` + `40` = `(def40`, since
      // the position a comment abuts is where the block below it starts. Seed 14003230)
      if (
        put.insert &&
        !gone.some((g) => g.from <= put.from && g.to >= put.from)
      ) {
        const word = /[^\s()[\]{},;]/;
        if (
          put.from > 0 &&
          word.test(t[put.from - 1]) &&
          word.test(put.insert[0])
        )
          put = { ...put, insert: " " + put.insert };
        if (
          put.to < t.length &&
          word.test(t[put.to]) &&
          word.test(put.insert[put.insert.length - 1]) &&
          !gone.some((g) => g.from === put.to)
        )
          put = { ...put, insert: put.insert + " " };
      }
      for (const g of gone)
        if (put.from > g.from && put.from < g.to)
          throw new Error("cannot move a block there");
      const planned = [...gone, put].sort(
        (a, b) => a.from - b.from || a.to - b.to
      );
      for (let i = 1; i < planned.length; i++)
        if (planned[i - 1].to > planned[i].from)
          throw new Error("cannot move a block there");
      // (JavaScript without semicolons: a line that starts with `[`, `(` or a backtick would join the statement before it)
      const both = table.adjustChanges?.(t, planned) ?? planned;
      const put0 = put;
      put =
        both.find(
          (c) =>
            c.from === put0.from &&
            c.to === put0.to &&
            c.insert.startsWith(put0.insert)
        ) ?? put;
      // (the new text starts where the inserted text does, shifted by what was cut before it)
      let shift0 = 0;
      // (one added at the very place of the new text, such as CSS's `;`, comes before it too)
      for (const g of both)
        if (
          g !== put &&
          (g.from < put.from ||
            (g.from === put.from && both.indexOf(g) < both.indexOf(put)))
        )
          shift0 += g.insert.length - (g.to - g.from);
      // collapsed blocks inside the moved ones (each with its path down from the moved block) stay collapsed at the new place
      const pathDown = (top: BNode, n: BNode): number[] => {
        const p: number[] = [];
        for (let c: BNode = n; c !== top; c = parentOfN(c) as BNode)
          p.unshift(
            parentOfN(c)!
              .slots.flatMap((q) => q.nodes)
              .indexOf(c)
          );
        return p;
      };
      const folded = moved.map((m) =>
        renderer
          .collapsedNodes()
          .filter((c) => {
            for (let a: BNode | null = c; a; a = parentOfN(a))
              if (a === m) return true;
            return false;
          })
          .map((c) => pathDown(m, c))
      );
      stats.edits++;
      moving = true;
      try {
        view.dispatch({
          changes: both,
          annotations: [isolateHistory.of("full")],
          userEvent: "input.block",
        });
      } finally {
        moving = false;
      }
      if (folded.some((f) => f.length)) {
        let cursor = 0;
        moved.forEach((m, i) => {
          const at =
            put.from +
            shift0 +
            put.insert.indexOf(snippets[i].split("\n")[0], cursor);
          cursor = put.insert.indexOf(snippets[i].split("\n")[0], cursor) + 1;
          const top = blockAt(at, snippets[i].length);
          if (!top) return;
          for (const path of folded[i]) {
            let n: BNode | undefined = top;
            for (const k of path) n = n?.slots.flatMap((q) => q.nodes)[k];
            if (n) renderer.setCollapsed(n, true);
          }
        });
      }
      // focus goes to the last block moved, as in the old editor
      const j = moved.indexOf(sorted[sorted.length - 1]);
      const upTo = j === 0 ? 0 : put.insert.indexOf(snippets[j - 1]) + 1;
      const at =
        put.from +
        shift0 +
        put.insert.indexOf(snippets[j].split("\n")[0], upTo);
      const found = blockAt(at, snippets[j].length);
      if (found) ed.focusDrawn(found);
    },
    change: dispatch,
    errorCount: (state) =>
      lstate(structuredHost.whole as EditorInternals, state ?? view.state).errs
        .length,
    hold: (node) => ({ id: node.id, kind: node.kind, place: placeOf(node) }),
    held: (h) => byId(h.id),
    holdSlot: (slot) => ({
      ownerId: slot.owner.id,
      ownerKind: slot.owner.kind,
      name: slot.name,
    }),
    heldSlot: (h) =>
      byId(h.ownerId)?.slots.find((q) => q.name === h.name) ?? null,
    focusHeld(h) {
      const now = byId(h.id);
      if (now) return ed.focusDrawn(now);
      const near = nearestDrawn(resolvePlace([...h.place]).node);
      if (near) ed.focusDrawn(near);
    },
    focusNode(node) {
      // (CodeMirror draws only what is near the screen: a block far from it is brought there first, which draws it. The editor's own
      // code calls `focusDrawn`, which leaves the page where the person scrolled it)
      if (
        isBlockMode() &&
        alive(node) &&
        !hiddenByFold(node) &&
        !isAttached(node) &&
        !isDrawn(node)
      )
        view.dispatch({
          effects: EditorView.scrollIntoView(node.from, { y: "nearest" }),
        });
      ed.focusDrawn(node);
    },
    focusDrawn(node) {
      // (a comment that goes with a block is not a block: the focus goes to the block)
      notStale(node, byId(node.id));
      if (currentMode() === "structured") {
        // (structured mode has no focused block: the node is selected, whole, as the structural motions select it)
        const n = byId(node.id);
        if (n && n.kind !== "program" && n.kind !== "error")
          view.dispatch({
            selection: { anchor: n.from, head: n.to },
            scrollIntoView: true,
          });
        return;
      }
      if (alive(node) && isAttached(node)) node = ownerOf(node) ?? node;
      // (a block that an edit has taken out of the tree, such as the one an edit box was opened at, or a piece of text that did not parse,
      // which is no block: focus goes to the block at its place)
      // (or one inside a collapsed block, which has no place to be focused: the collapsed block that holds it)
      if (!alive(node) || !drawn(node) || hiddenByFold(node)) {
        const near = nearestDrawn(
          alive(node)
            ? node
            : resolvePlace(allowStale(() => placeOf(node))).node // (a node a page gives that is gone: its own place, as it was)
        );
        if (!near) return;
        node = near;
      }
      if (!isDrawn(node)) return;
      const el = renderer.element(node);
      el.focus();
      if (typeof el.scrollIntoView === "function")
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
    focusedNode: focusedBlock,
    get mode() {
      return currentMode();
    },
    setMode: (mode) => switchMode(asMode(mode)),
    modeProblem,
    onModeChange(fn) {
      modeListeners.add(fn);
      return () => modeListeners.delete(fn);
    },
    clearHistory,
    stats: () => ({ ...stats }),
    heightStats: () => ({ ...hstats }),
    destroy() {
      gone = true;
      stopWatching?.();
      notice?.remove();
      if (sayTimer) clearTimeout(sayTimer);
      if (retryTimer !== null) clearTimeout(retryTimer);
      retryTimer = null;
      if (redrawReset !== null && typeof cancelAnimationFrame !== "undefined")
        cancelAnimationFrame(redrawReset);
      redrawReset = null;
      if (judgeTimer !== null) clearTimeout(judgeTimer);
      judgeTimer = null;
      unqueue();
      region.remove();
      interaction.detach();
      heightWatch?.disconnect();
      sizeWatch?.disconnect();
      resizeWin?.removeEventListener("resize", onResize);
      for (const type of leaveEvents)
        leaveWin.removeEventListener(type, noteLeave, true);
      for (const off of ownListeners.splice(0)) off();
      view.destroy();
    },
  };

  // a line's height can change without a document change (a box opens in a block, the mouse is over a gap that grows, a block takes the focus):
  // CodeMirror's own observer does not see it (the editor box has a fixed height, so the content's size does not change), and the gutter
  // would keep the old heights. Each drawn root is watched.
  let heightWatch: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    heightWatch = new ResizeObserver((entries) => {
      if (gone) return;
      for (const e of entries) heights.learn(e.target as HTMLElement);
      remeasureHeights();
    });
    renderer.watch = (el) => heightWatch?.observe(el);
    renderer.unwatch = (el) => heightWatch?.unobserve(el);
  }
  /**
   * The heights of the roots, for CodeMirror's height map (doc/experiments/cm6-height-measurement.md). A root is one line to CodeMirror, and a
   * line it has not drawn is estimated from its text: one line of text for a root, 5 to 6 times too low on average. Its measure loop then finds
   * the truth a viewport at a time, and a collapse of everything in a long document makes it give up ("Viewport failed to stabilize": the
   * update of its last round is dropped). So each root says how high it is (`RootWidget.estimatedHeight`): the last height measured for
   * it in that collapse state, else its source lines times the ratio learned from the roots measured so far.
   * An estimate reaches the map only when a line is built again (a text change, or a refresh after a zoom). A collapse or an expand changes no
   * text, and CodeMirror keeps a line's old height through a decoration change of the same length (`HeightMapText.replace`; reproduced in plain
   * CodeMirror, still so in 6.44.3), so the heights of the roots it has not drawn are written into its map then (`seed`), with the same private
   * call `feedUnmeasured` makes, and the line at the top of the scroller is kept where it was. Without that call the estimates are off too:
   * alone they made things worse (the drawn roots right, the others stale).
   */
  const heights = (() => {
    const vsOf = () =>
      (view as unknown as { viewState?: { heightMap?: unknown } }).viewState;
    /** the last height of each root's line, by id and collapse state (px, unscaled) */
    const known = new Map<string, number>();
    // (running sums of height / (source lines x line height), for roots never drawn, and of the heights of collapsed roots)
    let ratioSum = 0;
    let ratioN = 0;
    let foldSum = 0;
    let foldN = 0;
    const keyOf = (n: BNode): string =>
      n.id + (renderer.isCollapsed(n) ? "c" : "");
    const linesOf = (n: BNode): number => {
      const d = view.state.doc;
      const a = Math.min(n.from, d.length);
      return (
        d.lineAt(Math.min(Math.max(n.to, a), d.length)).number -
        d.lineAt(a).number +
        1
      );
    };
    const usable = (): boolean => !!vsOf()?.heightMap;
    /** the height of a root's line as it is now (collapsed or not) */
    const estimate = (node: BNode): number => {
      // (while the view is made, CodeMirror's own estimate: it measures the line height on its first look and builds the map again then)
      if (!view || !usable()) return -1;
      // (CodeMirror also asks the widgets of decorations it is comparing, whose node can be a copy from a state that is gone: the root is
      // looked up by id in the current state, whose positions are the ones of the text being measured)
      const n = byId(node.id);
      const k = known.get(keyOf(n ?? node));
      if (k !== undefined) return k;
      if (!n) return -1;
      const lh = view.defaultLineHeight;
      if (renderer.isCollapsed(n)) return foldN ? foldSum / foldN : lh * 1.5;
      return Math.max(lh, linesOf(n) * lh * (ratioN ? ratioSum / ratioN : 2));
    };
    /** a root's element changed size: the height of its line is what CodeMirror will hold for it when it is not drawn */
    const learn = (el: HTMLElement): void => {
      if (!view || !el.isConnected) return;
      const line = el.closest(".cm-line");
      const id = Number(el.getAttribute("data-id"));
      if (!line || !(id >= 0)) return;
      const n = byId(id);
      if (!n || !isTop(n)) return;
      const h = line.getBoundingClientRect().height / (view.scaleY || 1);
      if (!(h > 0)) return;
      // (ids of blocks that left the tree are dropped now and then, so that a long session does not keep them all)
      if (known.size > 4 * (liveValue().roots.length + 64))
        for (const k of Array.from(known.keys()))
          if (!byId(parseInt(k, 10))) known.delete(k);
      known.set(keyOf(n), h);
      if (renderer.isCollapsed(n)) {
        foldSum += h;
        foldN++;
      } else {
        ratioSum += h / (linesOf(n) * view.defaultLineHeight);
        ratioN++;
      }
    };
    /** the map's node of the line at `pos`: its branches hold a left part, maybe a line break, and a right part (CodeMirror's own layout) */
    type HNode = {
      left?: HNode;
      right?: HNode;
      length: number;
      break?: number;
      outdated: boolean;
      widgetHeight?: number;
    };
    const nodeAt = (map: HNode, pos: number): HNode => {
      let n = map;
      let off = 0;
      while (n.left && n.right) {
        const rs = off + n.left.length + (n.break ?? 0);
        if (pos < rs) n = n.left;
        else {
          off = rs;
          n = n.right;
        }
      }
      return n;
    };
    /**
     * After a collapse or an expand (`changed`: the roots whose height it changes): the roots CodeMirror does not draw get their new heights
     * from CodeMirror itself. A collapse replaces no decoration (a root's widget is the same widget: `RootWidget.eq`), so CodeMirror's map
     * keeps each line as it was, with the widget height it had when it was made. Each such line's node is given the root's estimate as its
     * widget height and marked out of date; the measure that the collapse asks for anyway (`remeasureHeights`) estimates such a node again
     * from its widget height, which is a change of heights in CodeMirror's own cycle: it draws the spacers for the lines it does not draw,
     * and the line numbers and its viewport from them. (Written into the map directly, the heights came outside that cycle, and each of
     * those had to be made again by hand: soak seeds 1076 and 663, the numbers off their blocks by up to 58 px.)
     * A line is then put back where it was on the screen (CodeMirror's own anchor does not hold through this: the probe kept the top
     * line in 14 of 72 collapses, 43 with this): the line of `keep` (the block the action is about, which takes the focus), kept within
     * the scroller, else the top line. (Anchored on the top line always, a collapse of everything scrolled back to it after the focus had
     * brought the focused root into view, and the root left the page: e2e/ported/collapse-all-focus)
     */
    const seed = (changed: Iterable<BNode>, keep?: BNode | null): void => {
      const vs = vsOf();
      if (!vs || !vs.heightMap || !isBlockMode()) return;
      const d = view.state.doc;
      // (where things are before the measure moves them)
      const sd = view.scrollDOM;
      const atTop = Math.max(
        0,
        sd.getBoundingClientRect().top - view.documentTop
      );
      const k = keep ? byId(keep.id) : null;
      const anchor = k
        ? view.lineBlockAt(d.lineAt(k.from).from)
        : view.lineBlockAtHeight(atTop);
      // (how far below the scroller's top the anchor's line is to be: where it is now; a kept block is kept in the upper half of the scroller)
      const below = k
        ? Math.min(Math.max(anchor.top - atTop, 0), sd.clientHeight / 2)
        : anchor.top - atTop;
      let marked = false;
      for (const r0 of changed) {
        const r = byId(r0.id);
        if (!r || !drawn(r)) continue;
        if (renderer.has(r) && renderer.element(r).isConnected) continue; // (drawn: CodeMirror measures it)
        const h = estimate(r);
        if (!(h > 0)) continue;
        const n = nodeAt(vs.heightMap as HNode, d.lineAt(r.from).from);
        if (!("widgetHeight" in n)) {
          // (a map that is not laid out this way: CodeMirror's own estimates stand, and the soak sees the count)
          hstats.privateFailures++;
          return;
        }
        n.widgetHeight = h;
        n.outdated = true;
        marked = true;
      }
      // (after the measure that takes the new heights; a dispatch is refused while CodeMirror updates)
      if (marked && (sd.scrollTop > 0 || k))
        afterMeasure(() =>
          view.dispatch({
            effects: EditorView.scrollIntoView(anchor.from, {
              y: "start",
              yMargin: below,
            }),
          })
        );
    };
    return { estimate, learn, seed };
  })();
  renderer.estimate = heights.estimate;
  /** what the block editor needs of a state, beside the page's own extensions (`userComp`) */
  const ownExtensions = (): Extension[] => [
    historyComp.of(history()),
    focusInHistory,
    editGuardFilter(
      (s) => lstate(structuredHost.whole as EditorInternals, s).errs.length
    ),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    field,
    patchPage,
    modeField,
    soundField,
    soundsInitially.of(options.sounds !== false),
    // (after the tree field: they drop the ids of nodes that left the tree, which the tree field has just updated)
    idStateFields,
    aliveIds.of((st) => {
      st.field(field); // (computes the tree field first, in the state being made)
      const v = st.field(field);
      return (id) => id === programId || v.ids.has(id);
    }),
    keepRangesOrdered,
    selectWholeBlocks(structureHost(() => structuredHost.whole)),
    compartment.of(blockExtension),
    // (the heights are checked in text mode too: the gutter's numbers go stale there the same way)
    EditorView.updateListener.of((u) => {
      renderer.paintMarks(u.startState, u.state);
      if (u.heightChanged || u.viewportChanged || u.geometryChanged)
        checkGutterLater();
    }),
  ];
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [userComp.of(options.extensions ?? []), ...ownExtensions()],
    }),
    dispatchTransactions(trs, v) {
      for (const t of trs) recorder.transaction(t);
      if (trs.some((t) => t.docChanged)) settleHistoryFocus();
      const snap = trs.some((t) => t.docChanged) ? takeSnapshot() : null;
      const before = v.state;
      // (a comment that has the focus may come to go with a block, and is then hidden: the focus goes to that block)
      const hadFocus = trs.some((t) => t.docChanged) ? focusedBlock() : null;
      const hadFocusId = hadFocus ? hadFocus.id : null;
      const hadComment = !!hadFocus && hadFocus.kind === "comment";
      v.update(trs);
      // (the history's undo and redo skip the filters, and the selection they restore is one mapped through changes: an INVERTED range
      // (from > to) can come out of it, and CodeMirror's own Delete then throws "Invalid change range")
      if (v.state.selection.ranges.some((r) => r.from > r.to))
        v.dispatch({
          selection: EditorSelection.create(
            v.state.selection.ranges.map((r) =>
              r.from > r.to ? EditorSelection.cursor(r.to) : r
            ),
            v.state.selection.mainIndex
          ),
          userEvent: "select.undo",
        });
      // (a line next to a changed range that CodeMirror estimates again, and whose block did not change size, is not told about by the
      // observer of the roots: its height is read again once the page is laid out)
      if (isBlockMode() && snap) remeasureLater();
      const histTarget = historyTarget(trs);
      if (pendingCells.length) queueMicrotask(settleHistoryFocus);
      // what undo and redo say they undid or redid: the words of the edit ("changed 22"), kept in two stacks in step with the history
      if (isBlockMode())
        for (const t of trs) {
          if (!t.docChanged) continue;
          if (t.isUserEvent("undo")) {
            const d = done.pop();
            if (d !== undefined) undone.push(d);
            say(msg.undid(d));
          } else if (t.isUserEvent("redo")) {
            const d = undone.pop();
            if (d !== undefined) done.push(d);
            say(msg.redid(d));
          } else if (t.isUserEvent("input.block")) {
            done.push(describeChange(t, before));
            undone.length = 0;
          }
        }
      if (trs.some((t) => t.docChanged)) renderer.refreshComments();
      const nowFocus =
        hadComment && hadFocusId !== null ? byId(hadFocusId) : null;
      if (nowFocus) {
        const owner = isAttached(nowFocus) ? ownerOf(nowFocus) : null;
        if (owner && isDrawn(owner)) ed.focusDrawn(owner);
      }
      carryMarks(snap);
      // blocks that are new inside a selected block are selected with it
      if (trs.some((t) => t.docChanged)) {
        const add: BNode[] = [];
        for (const m of renderer.selected())
          walk(m, (n) => {
            if (!renderer.isSelected(n)) add.push(n);
          });
        renderer.setSelectedMany(add, true);
      }
      if (!focusFromHistory(histTarget)) restoreFocus(snap, trs);
      keepFocusInEditor(snap);
      // undo and redo scroll to the old selection (the top, for block edits): show what changed instead
      const last = trs.find(
        (t) => t.docChanged && (t.isUserEvent("undo") || t.isUserEvent("redo"))
      );
      if (last) {
        let at = -1;
        last.changes.iterChangedRanges((_a, _b, fromB) => {
          if (at < 0) at = fromB;
        });
        if (at >= 0) {
          v.dispatch({
            effects: EditorView.scrollIntoView(at, { y: "nearest" }),
          });
          if (!focusFromHistory(histTarget)) restoreFocus(snap, trs);
        }
      }
    },
  });
  created = null; // (the editor has a view: the state it was made with is let go)
  createdText = null;
  renderer.attach({
    state: () => view.state,
    dispatch: (effect) => {
      if (!gone) view.dispatch({ effects: effect });
    },
    resolve: (id, st) =>
      lookup((st ?? view.state).field(field), id) ?? undefined,
    roots: () => liveValue().roots,
  });
  // (an edit box, such as the pending one of a top-level entry, goes out of the page with a block when the scroll leaves it: its focus is
  // kept in the editor the same way; soak seed 1847)
  const holdsFocus = (t: HTMLElement | null): t is HTMLElement =>
    !!t && (!!renderer.nodeOf(t) || t.classList.contains("blocks-edit"));
  /** the block `id` lost the focus without the user's doing: it gets the focus back when it is drawn again */
  function armRefocus(id: number): void {
    lostBlock = { id, until: performance.now() + 1000 };
    // (the new element may not be in the page yet when the update's listener looks: a few more looks)
    const again = (left: number) => () => {
      if (!gone && lostBlock && !refocusLostBlock() && left > 0)
        setTimeout(again(left - 1), 10);
    };
    setTimeout(again(12), 0);
  }
  /** the last press or touch in the editor: a focus that moves to the text just after one is the user's own */
  let lastPointerAt = -1e9;
  for (const type of ["pointerdown", "mousedown", "touchstart"])
    listen(view.dom, type, () => (lastPointerAt = performance.now()), true);
  /** a block took the focus and has not reported giving it up: if the text has it next, with no press between, the block's element was taken out of the page */
  let blockHasFocus = false;
  listen(view.dom, "focusin", ((e: FocusEvent) => {
    const t = e.target as HTMLElement | null;
    const had = blockHasFocus;
    blockHasFocus = !!t && t !== view.contentDOM;
    focusedEl = holdsFocus(t) ? t : null;
    if (t !== view.contentDOM) lostBlock = null;
    // (a command that redraws the focused block (fold all, grow) leaves the focus on the text in WebKit, which reports no focusout for the
    // element it took out of the page: the block that had the focus gets it back once it is drawn, as after a key and not a press)
    else if (
      had &&
      isBlockMode() &&
      !lostBlock &&
      lastId !== null &&
      !(t.classList && t.classList.contains("blocks-edit")) &&
      lastKeyAt > lastPointerAt &&
      performance.now() - lastKeyAt < 500
    )
      armRefocus(lastId);
    // (a loss that an earlier focusout reported is over: the focus went on to this element, which the update must not forget. Soak seed 3504867:
    // a box closed by Escape reports its loss, the block takes the focus, and the update that reads the report then wiped the block it had just seen)
    lostBlockFocus = false;
  }) as EventListener);
  listen(view.dom, "focusout", ((e: FocusEvent) => {
    const t = e.target as HTMLElement | null;
    blockHasFocus = false;
    if (isBlockMode() && !e.relatedTarget && holdsFocus(t)) {
      lostBlockFocus = true;
      const lost = t ? renderer.nodeOf(t) : null;
      if (
        lost &&
        !t!.classList.contains("blocks-edit") &&
        performance.now() - lastLeaveGesture >= 60 // (a press or a Tab outside gives up its focus in the same task: the loss comes at once)
      ) {
        armRefocus(lost.id);
      }
      recoverFocusLater(t, performance.now() - lastLeaveGesture < 400);
    }
    if (t === focusedEl) focusedEl = null;
  }) as EventListener);
  /**
   * A block that has the focus can lose it with no later update to notice: an edit hides it (a collapsed ancestor) or CodeMirror takes it
   * out and puts it back, and WebKit reports it by a `focusout` with nowhere to go (or by none) AFTER the last update, so the focus rests on
   * the page body. One macrotask after such a `focusout`, if the body still has the focus, it goes back to the block (or the nearest
   * enclosing block that is shown, or the editor's text) - unless the user left on purpose: a press outside the editor or a Tab just before.
   */
  let lastLeaveGesture = -1e9;
  const leaveWin = view.dom.ownerDocument;
  const noteLeave = (e: Event): void => {
    if (e.type === "keydown" && (e as KeyboardEvent).key !== "Tab") return;
    if (e.type !== "keydown" && view.dom.contains(e.target as Node)) return;
    lastLeaveGesture = performance.now();
  };
  const leaveEvents = ["keydown", "pointerdown", "mousedown", "touchstart"];
  for (const type of leaveEvents)
    leaveWin.addEventListener(type, noteLeave, true);
  /** the last key pressed in the editor: a block that is out of the viewport after a COMMAND is scrolled back to; after a scroll by the user it is not */
  let lastKeyAt = -1e9;
  for (const type of ["keydown", "pointerdown", "mousedown", "touchstart"])
    listen(
      view.dom,
      type,
      () => {
        lostBlock = null;
        if (type === "keydown") lastKeyAt = performance.now();
      },
      true
    );
  function recoverFocusLater(t: HTMLElement, userLeft: boolean): void {
    if (userLeft) return;
    setTimeout(() => {
      if (gone || !isBlockMode() || holdFocus) return;
      const d = view.dom.ownerDocument;
      const a = d.activeElement;
      if (a && a !== d.body && a !== d.documentElement && a.isConnected) return;
      for (
        let el: HTMLElement | null = t;
        el && el !== view.contentDOM;
        el = el.parentElement
      ) {
        if (!el.isConnected || !holdsFocus(el) || !el.getClientRects().length)
          continue;
        el.focus({ preventScroll: true });
        if (d.activeElement === el) return;
      }
      view.contentDOM.focus({ preventScroll: true });
    }, 0);
  }
  injectSheets(view.dom, table);
  // the end of a press or a drag lays the blocks out again (the gap under the mouse goes) after CodeMirror's last measure of the drag, and a
  // size that went down and up again between two frames is reported by no observer: the heights are compared with the lines once it is over
  for (const type of ["pointerup", "pointercancel", "mouseup", "touchend"])
    listen(
      view.dom,
      type,
      () => {
        gutterRepairs = 0;
        checkGutterLater();
      },
      true
    );
  // a window resize or a page zoom wraps lines differently (a wrapped line gets taller or shorter) without any editor update: the heights
  // are read again and compared with the page, with a second look after the browser has settled
  const onResize = (): void => {
    if (gone) return;
    gutterRepairs = 0;
    remeasureHeights(true);
    checkGutterLater();
    retryCheckLater(true);
  };
  const resizeWin = view.dom.ownerDocument.defaultView;
  resizeWin?.addEventListener("resize", onResize);
  let sizeWatch: ResizeObserver | null = null;
  if (typeof ResizeObserver !== "undefined") {
    let lastWidth = -1;
    sizeWatch = new ResizeObserver(() => {
      const w = view.dom.clientWidth;
      if (w === lastWidth) return;
      const first = lastWidth < 0;
      lastWidth = w;
      if (!first) onResize();
    });
    sizeWatch.observe(view.dom);
  }

  listen(
    view.contentDOM,
    "mousedown",
    ((e: MouseEvent) => {
      mouseHeld = e.button === 0;
    }) as EventListener,
    true
  );
  listen(
    leaveWin,
    "mouseup",
    (() => (mouseHeld = false)) as EventListener,
    true
  );
  // the next key or touch of the pointer settles which block an edit left focused (a redo goes back to it)
  for (const type of ["keydown", "pointerdown", "mousedown", "touchstart"])
    listen(view.dom, type, settleHistoryFocus as EventListener, true);
  // the API entry points that change something are logged as actions of their own when called by a page or a test (inside a key or a mouse
  // handler they are part of that action)
  const named = <K extends keyof EditorInternals>(
    name: K,
    action: (...a: never[]) => string,
    target: (...a: never[]) => BNode | null,
    detail?: (...a: never[]) => Record<string, unknown> | undefined
  ): void => {
    const orig = (ed[name] as unknown as (...a: unknown[]) => unknown).bind(ed);
    (ed as unknown as Record<string, unknown>)[name] = (...a: unknown[]) =>
      ed.act(
        (action as (...x: unknown[]) => string)(...a),
        (target as (...x: unknown[]) => BNode | null)(...a),
        detail &&
          (detail as (...x: unknown[]) => Record<string, unknown> | undefined)(
            ...a
          ),
        () => orig(...a)
      );
  };
  named(
    "insertTemplate",
    () => "template",
    ((_n: string, anchor?: BNode | null) => anchor ?? null) as never,
    ((n: string) => ({ name: n })) as never
  );
  named(
    "insertTemplateAt",
    () => "templateAt",
    ((
      _n: string,
      t: { slot: Slot; index: number } | { blank: BNode } | { at: number }
    ) => ("at" in t ? null : "blank" in t ? t.blank : t.slot.owner)) as never,
    ((n: string) => ({ name: n })) as never
  );
  named(
    "setMode",
    () => "mode",
    () => null,
    ((mode: Mode | boolean) => ({ mode: asMode(mode) })) as never
  );
  named(
    "collapse",
    ((_n: BNode, on: boolean) => (on ? "collapse" : "expand")) as never,
    ((n: BNode) => n) as never
  );
  named(
    "collapseAll",
    ((on: boolean) => (on ? "collapseAll" : "expandAll")) as never,
    () => null
  );
  named(
    "collapseRoot",
    ((_n: BNode, on: boolean) => (on ? "collapseRoot" : "expandRoot")) as never,
    ((n: BNode) => n) as never
  );
  named("toggleSelect", () => "toggleSelect", ((n: BNode) => n) as never);
  named(
    "clearSelection",
    () => "clearSelection",
    () => null
  );
  named("insertText", () => "insertText", ((s: Slot) => s.owner) as never);
  named("removeNode", () => "removeNodes", ((n: BNode) => n) as never);
  named(
    "removeNodes",
    () => "removeNodes",
    ((n: BNode[]) => n[0] ?? null) as never
  );
  named("replaceText", () => "replaceText", ((n: BNode) => n) as never);
  named("pasteText", () => "pasteText", ((n: BNode | null) => n) as never);
  named("pasteTexts", () => "pasteTexts", ((n: BNode | null) => n) as never);
  named(
    "replaceWithTexts",
    () => "replaceWithTexts",
    ((n: BNode) => n) as never
  );
  named(
    "moveNodes",
    () => "moveNodes",
    ((n: BNode[]) => n[0] ?? null) as never
  );
  named("moveNode", () => "moveNodes", ((n: BNode) => n) as never);
  named("setComment", () => "setComment", ((n: BNode) => n) as never);
  const unguarded: Record<string, () => unknown> = {};
  // the methods that only make sense with blocks showing throw in text mode (the old editor's rule)
  for (const name of [
    "roots",
    "focusedNode",
    "selection",
    "selectedBlocks",
  ] as const) {
    const orig = ed[name] as () => unknown;
    unguarded[name] = orig;
    (ed as unknown as Record<string, () => unknown>)[name] = () => {
      if (!isBlockMode())
        throw new Error(`${name}() is only available in block mode`);
      return orig();
    };
  }
  // A node or a slot that a caller holds across an edit can be an old copy of the block (see `current`): every method takes the current ones
  const fresh = (x: unknown): unknown => {
    if (!x || typeof x !== "object") return x;
    if (Array.isArray(x)) {
      let any = false;
      const out = x.map((y) => {
        const z = fresh(y);
        if (z !== y) any = true;
        return z;
      });
      return any ? out : x;
    }
    const o = x as Record<string, unknown>;
    if (typeof o.id === "number" && Array.isArray(o.slots) && "kind" in o)
      return current(o as unknown as BNode) ?? x;
    if (
      typeof o.name === "string" &&
      Array.isArray(o.nodes) &&
      o.owner &&
      "kind" in o
    ) {
      const sl = o as unknown as Slot;
      const owner = current(sl.owner);
      return owner && owner !== sl.owner
        ? (owner.slots.find((q) => q.name === sl.name) ?? x)
        : x;
    }
    if (Object.getPrototypeOf(o) !== Object.prototype) return x;
    let out: Record<string, unknown> | null = null;
    for (const k of Object.keys(o)) {
      const z = fresh(o[k]);
      if (z !== o[k]) (out ??= { ...o })[k] = z;
    }
    return out ?? x;
  };
  // The editor's own code (the interaction layer, the search) works on `raw`, whose methods take what they are given as it is: they keep ids
  // and look nodes up in the current state. What a page or a test calls is `whole`: the same methods, each taking the current version of the
  // nodes and slots it is given (a caller may hold one across an edit). `lastError` and the other plain properties are forwarded.
  /**
   * `EditorView.setState`: another state, with another document. A state that is not one of this editor's (`EditorState.create(...)`) keeps
   * its own extensions and gets the editor's beside them, as a new editor would; the page's earlier ones go, as in CodeMirror. The mode is
   * kept. A state saved from this editor (`ed.state`) is put back as it is.
   */
  const setState = (next: EditorState): void => {
    if (gone) return;
    const mode = currentMode();
    if (next.field(field, false) === undefined)
      next = next.update({
        effects: StateEffect.appendConfig.of([
          userComp.of([]),
          ...ownExtensions(),
        ]),
      }).state;
    view.setState(next);
    // (a view that gets a state this way calls no listener: what an edit would have brought up to date is done here)
    done.length = 0;
    undone.length = 0;
    ed.clearActivityLog();
    if (currentMode() !== mode) switchMode(mode);
    if (isBlockMode()) {
      renderer.refreshComments(true);
      marks();
    }
    remeasureHeights();
    checkGutterLater();
  };
  Object.assign(ed, { setState });
  // (CodeMirror's `focus` and `hasFocus` are of its text; a block that has the focus is the editor's focus too)
  Object.defineProperty(ed, "focus", {
    value: () => {
      if (isBlockMode()) ed.focusEditor();
      // (no block to take it, or the one that had it is scrolled away: the editor still gets the focus)
      if (!isBlockMode() || !view.dom.contains(document.activeElement))
        view.focus();
    },
  });
  Object.defineProperty(ed, "hasFocus", {
    get: () =>
      view.hasFocus ||
      (view.dom.ownerDocument.hasFocus() &&
        view.dom.contains(view.dom.ownerDocument.activeElement)),
  });
  // (one warning for each member, for the developer of the page; `ed.view` is CodeMirror's own and says nothing)
  const warned = new Set<string>();
  const raw = forwardView(
    ed,
    () => view,
    (name) => {
      const note = BLOCK_MODE_NOTES[name];
      if (!note || warned.has(name) || !isBlockMode()) return;
      warned.add(name);
      console.warn(
        `cm6-blocks: \`${name}\` in block mode: ${note}. (\`ed.view.${name}\` does the same without this warning.)`
      );
    }
  ) as EditorInternals;
  const whole = {} as EditorInternals;
  structuredHost.whole = whole;
  for (const name of Reflect.ownKeys(raw)) {
    const desc = Object.getOwnPropertyDescriptor(
      raw,
      name
    ) as PropertyDescriptor;
    const key = name as keyof EditorInternals;
    if ("value" in desc && typeof desc.value === "function") {
      const f = desc.value as (...x: unknown[]) => unknown;
      Object.defineProperty(whole, name, {
        ...desc,
        value:
          name === "destroy"
            ? f
            : (...a: unknown[]) =>
                f.apply(
                  raw,
                  allowStale(() => a.map(fresh))
                ),
      });
    } else if ("value" in desc) {
      Object.defineProperty(whole, name, {
        get: () => raw[key],
        set: (v) => {
          (raw as unknown as Record<PropertyKey, unknown>)[key] = v;
        },
        enumerable: desc.enumerable,
        configurable: true,
      });
    } else Object.defineProperty(whole, name, desc);
  }
  // `say` is the hook of a page (the announcer, a test): what it sets on `whole` is what the editor's own code says through
  const saySelf = raw.say;
  raw.say = (text: string) => whole.say(text);
  Object.defineProperty(whole, "say", {
    value: saySelf,
    writable: true,
    enumerable: true,
    configurable: true,
  });
  const interaction = attachInteraction(raw);
  // the active block, for assistive technology: the real attribute on the element with role="tree"
  // (cleared when the focus leaves the blocks), and the old editor's misspelling on the scroller
  const setActive = (id: string | null): void => {
    if (id) view.contentDOM.setAttribute("aria-activedescendant", id);
    else view.contentDOM.removeAttribute("aria-activedescendant");
    // COMPATIBILITY SHIM: `aria-activedescendent` (sic) is not an ARIA attribute and a screen reader ignores it;
    // the old editor writes it on CodeMirror's scroller and its tests read it back. Kept in step with the real one.
    if (id) view.scrollDOM.setAttribute("aria-activedescendent", id);
    else view.scrollDOM.removeAttribute("aria-activedescendent");
  };
  listen(view.dom, "focusout", ((e: FocusEvent) => {
    const to = (e as FocusEvent).relatedTarget as Element | null;
    if (!to || !renderer.nodeOf(to) || !view.contentDOM.contains(to))
      setActive(null);
    placed?.classList.remove("blocks-comment-above");
    placed = null;
  }) as EventListener);
  /**
   * The popup with a block's comment hangs from the top of the block; where that would put it below the bottom of the editor it is held at
   * the block's bottom edge instead and grows upwards (unless that leaves it above the top too). Placed when a block gets focus, and again
   * a frame later and when the editor scrolls.
   */
  let placed: HTMLElement | null = null;
  const placePopup = (): void => {
    if (gone) return;
    const el = view.contentDOM.ownerDocument.activeElement;
    const pop = el?.querySelector?.(
      ":scope > .blocks-comment"
    ) as HTMLElement | null;
    // (the popup that was held at the bottom edge when its block had the focus is let go of when the focus is elsewhere: a block that kept
    // its element through an undo or a drop keeps the class otherwise)
    if (placed && placed !== pop)
      placed.classList.remove("blocks-comment-above");
    placed = pop;
    if (!pop) return;
    pop.classList.remove("blocks-comment-above");
    const room = view.dom.getBoundingClientRect();
    if (pop.getBoundingClientRect().bottom > room.bottom) {
      pop.classList.add("blocks-comment-above");
      if (pop.getBoundingClientRect().top < room.top)
        pop.classList.remove("blocks-comment-above");
    }
  };
  listen(view.scrollDOM, "scroll", placePopup);
  listen(view.scrollDOM, "scroll", checkDrawnLater);
  listen(view.dom, "focusin", ((e: FocusEvent) => {
    const n = renderer.nodeOf(e.target as Element);
    // focus came to a block that holds the one that had it (Left, Up, a click on the parent): its reader may not read an ancestor's label, so it is said
    const from = e.relatedTarget as Element | null;
    const was =
      from && view.contentDOM.contains(from) ? renderer.nodeOf(from) : null;
    if (n && was && n !== was && n.kind !== "program") {
      for (let p = parentOfN(was); p; p = parentOfN(p))
        if (p.id === n.id) {
          say(ed.summarizeBlock(n));
          break;
        }
    }
    if (n) lastId = n.id;
    const block = (e.target as Element).closest?.(".blocks-node[data-id]");
    setActive(n && block && view.contentDOM.contains(block) ? block.id : null);
    unqueue();
    placePopup();
    requestAnimationFrame(placePopup);
    // the old editor: a block that can be edited in place says so, after a moment, unless something else is said or the focus moves
    if (
      n &&
      isBlockMode() &&
      n.slots.length === 0 &&
      (n.kind === "literal" || n.kind === "blank") &&
      !renderer.isCollapsed(n) &&
      !(e.target as Element).closest(".blocks-edit")
    )
      sayLater("Use enter to edit", 1250);
  }) as EventListener);
  summarize();
  if (options.collapseAll) ed.collapseAll(true);
  marks();
  internals.set(whole, {
    lookup,
    field,
    forceState: (v) => {
      const was = forced;
      forced = v;
      return was;
    },
    blockMode: () => isBlockMode(),
    unguarded,
  });
  acceptIds(whole, byId);
  return whole;
}

/**
 * The public calls (`BlockEditor`, api.ts) also take a block's id where they take a block, and `pasteText` a list of texts. Done here, over
 * the finished methods, so that the editor's own code goes on passing nodes.
 */
function acceptIds(
  ed: EditorInternals,
  byId: (id: number) => BNode | null
): void {
  const node = (x: unknown): unknown => {
    if (typeof x !== "number") return x;
    const n = byId(x);
    if (!n) throw new Error(`no block with id ${x}`);
    return n;
  };
  const methods = ed as unknown as Record<string, (...a: unknown[]) => unknown>;
  const wrap = (name: string, map: (args: unknown[]) => unknown[]): void => {
    const f = methods[name];
    methods[name] = (...args) => f.apply(ed, map(args));
  };
  const first = ([x, ...more]: unknown[]) => [node(x), ...more];
  for (const name of [
    "parentOfNode",
    "slotOfNode",
    "isBlank",
    "commentOf",
    "replaceText",
    "setComment",
    "copyText",
    "edit",
    "focusNode",
    "toggleSelect",
    "collapse",
    "collapseRoot",
    "summarizeBlock",
    "readAncestors",
    "readChildren",
  ])
    wrap(name, first);
  wrap("removeNodes", ([ns, ...more]) => [
    (ns as unknown[]).map(node),
    ...more,
  ]);
  wrap("moveNodes", ([ns, target, ...more]) => {
    const t = target as { blank?: unknown };
    return [
      (ns as unknown[]).map(node),
      "blank" in t ? { blank: node(t.blank) } : t,
      ...more,
    ];
  });
  wrap("insertTemplate", ([name, anchor]) => [name, node(anchor)]);
  const paste = methods.pasteText;
  methods.pasteText = (anchor, text, before) =>
    Array.isArray(text)
      ? methods.pasteTexts(node(anchor), text, before)
      : paste.call(ed, node(anchor), text, before);
}

/**
 * The roots of the block tree that `state` holds (a state of this editor's view, or one made from it with `state.update(...)`). A state's
 * tree is never written to: this is how a test looks at an old state, or at one that was never applied.
 */
export function treeOf(
  ed: EditorInternals,
  state: EditorState
): readonly BNode[] {
  const inner = internals.get(ed) as { field: StateField<LState> };
  return state.field(inner.field).roots;
}

/**
 * Run `fn` with the positions of nodes read in `state` (a state of this editor's view, made from it or old), not in the state the view holds. A
 * node's `from` / `to` are relative to its root, and the root's start is in a state: this is how a test reads the offsets of another state.
 */
export function inState<T>(
  ed: EditorInternals,
  state: EditorState,
  fn: () => T
): T {
  const inner = internals.get(ed) as {
    field: StateField<LState>;
    forceState: (v: LState | null) => LState | null;
  };
  const prev = inner.forceState(state.field(inner.field));
  try {
    return fn();
  } finally {
    inner.forceState(prev);
  }
}

/** the node with this id in the tree that `state` holds (null: it has none); the look-up is the editor's own, by the state's id index */
export function nodeInState(
  ed: EditorInternals,
  state: EditorState,
  id: number
): BNode | null {
  const inner = internals.get(ed) as {
    lookup: (v: LState, id: number) => BNode | null;
    field: StateField<LState>;
  };
  return inner.lookup(state.field(inner.field), id);
}

/*
 * Stage 2c: the state-addressed reads. Each is a pure function of a state and a node (or id or position): no editor global, no `inState`.
 * A node answers for the state it is asked in; a node that the state does not hold (a root that state does not have, or anything in it)
 * is "not there": null.
 */
const lstate = (ed: EditorInternals, state: EditorState): LState =>
  state.field((internals.get(ed) as { field: StateField<LState> }).field);
/** the parent pointer of a node, read on purpose whatever state the node is of (the answer is then checked against the state asked) */
const up = (n: BNode): BNode | null => {
  const p = allowStale(() => n.parent);
  return p && p.kind !== "program" ? p : null;
};
/** the root that holds `n` (by the parent pointers inside the root) */
const topOf = (n: BNode): BNode => {
  let t = n;
  for (let p = up(t); p; p = up(t)) t = p;
  return t;
};
/** where the root `r` is in the state's roots (undefined: this state does not hold that root) */
const rankIn = (v: LState, r: BNode): number | undefined => {
  const at = v.ranks.get(r.id);
  return at !== undefined && v.roots[at] === r ? at : undefined;
};
const asNode = (
  ed: EditorInternals,
  state: EditorState,
  n: BNode | number
): BNode | null => {
  if (typeof n === "number") return nodeInState(ed, state, n);
  const v = lstate(ed, state);
  if (n.kind === "program") return n === v.prog ? n : null;
  return rankIn(v, topOf(n)) === undefined ? null : n;
};
/** the program node of `state` (its one slot holds the state's roots) */
export function programOf(ed: EditorInternals, state: EditorState): BNode {
  return lstate(ed, state).prog;
}
/** the parent of a node in `state` (a root's is the state's program node); null for the program, and for a node that `state` does not hold */
export function parentOf(
  ed: EditorInternals,
  state: EditorState,
  n: BNode | number
): BNode | null {
  const m = asNode(ed, state, n);
  if (!m || m.kind === "program") return null;
  return up(m) ?? lstate(ed, state).prog;
}
/** the slot of the parent that holds the node, in `state` */
export function slotOf(
  ed: EditorInternals,
  state: EditorState,
  n: BNode | number
): Slot | null {
  const m = asNode(ed, state, n);
  if (!m || m.kind === "program") return null;
  return up(m) ? (m.slot as Slot) : lstate(ed, state).prog.slots[0];
}
/** the place of a node in `state`: its root (and the root's position in the roots) and the steps down from the root, each a slot index and an index in the slot */
export function placeOf(
  ed: EditorInternals,
  state: EditorState,
  n: BNode | number
): {
  rank: number;
  root: BNode;
  path: { slot: number; index: number }[];
} | null {
  const m = asNode(ed, state, n);
  if (!m || m.kind === "program") return null;
  const path: { slot: number; index: number }[] = [];
  let c = m;
  for (let p = up(c); p; p = up(c)) {
    path.unshift({
      slot: p.slots.indexOf(c.slot as Slot),
      index: (c.slot as Slot).nodes.indexOf(c),
    });
    c = p;
  }
  return { rank: rankIn(lstate(ed, state), c) as number, root: c, path };
}
/** where the root of a node starts in `state` (undefined: the state does not hold that root) */
const rootStart = (v: LState, n: BlockNode): number | undefined => {
  if (!n.ro) return 0;
  const at = v.ranks.get(n.ro.id);
  return at !== undefined && v.roots[at] === n.ro.node
    ? v.starts.startOf(at)
    : undefined;
};
/** the range of a node in `state`: [from, to) (null: the state does not hold it). The program's is the whole text */
export function rangeOf(
  ed: EditorInternals,
  state: EditorState,
  n: BNode | number
): { from: number; to: number } | null {
  const v = lstate(ed, state);
  const m = asNode(ed, state, n);
  if (!m) return null;
  if (m.kind === "program") return { from: 0, to: state.doc.length };
  const b = m as BlockNode;
  const st = rootStart(v, b);
  return st === undefined ? null : { from: b.f + st, to: b.t + st };
}
/** the start of a node in `state` (null: the state does not hold it) */
export function posOf(
  ed: EditorInternals,
  state: EditorState,
  n: BNode | number
): number | null {
  return rangeOf(ed, state, n)?.from ?? null;
}
/** the innermost node of `state` that has `from <= pos < to` (null: none; the program is never answered) */
export function nodeAt(
  ed: EditorInternals,
  state: EditorState,
  pos: number
): BNode | null {
  const v = lstate(ed, state);
  let lo = 0;
  let hi = v.roots.length - 1;
  let i = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (v.starts.startOf(mid) <= pos) {
      i = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  while (i >= 0 && (v.roots[i] as BlockNode).t === 0) i--;
  if (i < 0) return null;
  const start = v.starts.startOf(i);
  let n = v.roots[i];
  if (pos >= (n as BlockNode).t + start) return null;
  for (;;) {
    let inner: BNode | null = null;
    for (const sl of n.slots)
      for (const c of sl.nodes) {
        const b = c as BlockNode;
        if (!inner && b.f + start <= pos && pos < b.t + start) inner = c;
      }
    if (!inner) return n;
    n = inner;
  }
}

const internals = new WeakMap<
  EditorInternals,
  {
    lookup: (v: LState, id: number) => BNode | null;
    field: StateField<LState>;
    forceState: (v: LState | null) => LState | null;
    blockMode: () => boolean;
    unguarded: Record<string, () => unknown>;
  }
>();

/** the block-only methods without the text-mode check (`roots`, `focusedNode`, `selection`, `selectedBlocks`): for tests and tools that read the tree in either mode */
export function inAnyMode(ed: EditorInternals): {
  roots(): BNode[];
  focusedNode(): BNode | null;
  selection(): BNode[];
  selectedBlocks(): BNode[];
} {
  const u = (internals.get(ed) as { unguarded: Record<string, () => unknown> })
    .unguarded;
  return u as never;
}

/**
 * How often the editor's tree differed from a fresh parse of the same text
 * while the text had Lezer error nodes, and the editor's roots were exactly what
 * its own (incrementally reparsed) Lezer tree gives. Lezer's incremental parse
 * is not guaranteed to recover from errors the way a fresh parse does.
 */
export const divergences = { count: 0 };

/* ------------------------------------------------------------- the checker */

const FIELDS = [
  "kind",
  "from",
  "to",
  "value",
  "dataType",
  "modifier",
  "keyword",
  "keywordTo",
  "brackets",
] as const;

/** where two DOM trees first differ, as a short description (for the checker's message) */
function domDiff(live: Element, fresh: Element, path = ""): string {
  const here = `${path}/${live.className.toString().split(" ").slice(0, 2).join(".")}`;
  const names = new Set([
    ...live.getAttributeNames(),
    ...fresh.getAttributeNames(),
  ]);
  for (const a of names)
    if (live.getAttribute(a) !== fresh.getAttribute(a))
      return `${here} @${a}: live ${live.getAttribute(a)}, fresh ${fresh.getAttribute(a)}`;
  if (live.children.length !== fresh.children.length)
    return `${here}: ${live.children.length} children, fresh ${fresh.children.length}`;
  if (live.children.length === 0 && live.textContent !== fresh.textContent)
    return `${here}: text ${live.textContent}, fresh ${fresh.textContent}`;
  for (let i = 0; i < live.children.length; i++) {
    const d = domDiff(live.children[i], fresh.children[i], `${here}[${i}]`);
    if (d) return d;
  }
  return "";
}

/**
 * The live block tree equals a fresh parse of the text (kinds, slots, values,
 * ranges); links and byId are right; decorations match the roots; the live DOM
 * equals a fresh drawing. Empty is fine.
 */
export function checkBlockEditor(ed: EditorInternals): string[] {
  const problems: string[] = [];
  const say = (m: string) => {
    if (problems.length < 30) problems.push(m);
  };
  const inner = internals.get(ed) as {
    field: StateField<LState>;
    blockMode: () => boolean;
  };
  const state = ed.view.state;
  const text = state.doc.toString();
  const prog = ed.doc.program;
  const roots = prog.slots[0].nodes;
  if (prog.to !== text.length)
    say(`program ends at ${prog.to}, the text has ${text.length}`);

  const refVersion = {};
  const compareLists = (live: BNode[], ref: BNode[], out: string[]): void => {
    const compare = (l: BNode, r: BNode, path: string): void => {
      for (const f of FIELDS) {
        if (l[f] !== r[f])
          return void out.push(
            `${path}: ${f} is ${String(l[f])}, expected ${String(r[f])}`
          );
      }
      if (l.slots.length !== r.slots.length)
        return void out.push(
          `${path}: ${l.slots.length} slots, expected ${r.slots.length}`
        );
      l.slots.forEach((ls, i) => {
        const rs = r.slots[i];
        if (ls.name !== rs.name || ls.kind !== rs.kind)
          return void out.push(`${path}: slot ${i} differs`);
        if (ls.nodes.length !== rs.nodes.length)
          return void out.push(
            `${path}.${ls.name}: ${ls.nodes.length} nodes, expected ${rs.nodes.length}`
          );
        ls.nodes.forEach((c, j) =>
          compare(c, rs.nodes[j], `${path}.${ls.name}[${j}]`)
        );
      });
      // the content hash (cached per document version) is the fresh parse's, for every node
      if (
        out.length === 0 &&
        contentHash(l, state.doc) !== contentHash(r, refVersion)
      )
        out.push(`${path}: content hash differs from a fresh parse's`);
    };
    if (live.length !== ref.length)
      return void out.push(`${live.length} roots, expected ${ref.length}`);
    live.forEach((r, i) => compare(r, ref[i], `roots[${i}]`));
  };
  const freshTree = (ed.options.parser as Parser).parse(text);
  const fresh = ed.language.parse(text);
  const diff: string[] = [];
  compareLists(roots, fresh, diff);
  if (diff.length) {
    const own = state.field(inner.field).tree;
    const mine: string[] = [];
    compareLists(roots, ed.language.fromTree(own, text), mine);
    let errors = false;
    for (const t of [own, freshTree])
      t.iterate({
        enter: (n) => {
          if (isDamage(ed.language.table, n)) errors = true;
        },
      });
    // (Lezer puts a skipped comment in another node when it reads on from an old tree: inside the statement before it, which ends without a
    // `;`, or as the parent of what follows an unterminated one. Neither tree has an error, and the editor draws what its own tree gives:
    // what is held to the fresh parse is the tree without its comments)
    const plain = (t: Tree): string => {
      let out = "";
      const walkIt = (c: ReturnType<Tree["cursor"]>): void => {
        do {
          const comment = /Comment$/.test(c.name);
          if (!comment) out += c.name;
          if (c.firstChild()) {
            if (!comment) out += "(";
            walkIt(c);
            if (!comment) out += ")";
            c.parent();
          }
          if (!comment) out += ",";
        } while (c.nextSibling());
      };
      walkIt(t.cursor());
      // (a node that held only a comment is no node with children)
      return out.replace(/([^,(]|^)\(\)/g, "$1");
    };
    if (mine.length === 0 && (errors || plain(own) === plain(freshTree)))
      divergences.count++;
    else
      for (const d of mine.length ? mine : diff)
        say(mine.length ? `(not what its own tree gives) ${d}` : d);
  }

  const seen = new Set<BNode>();
  const links = (n: BNode, path: string): void => {
    if (seen.has(n)) return say(`${path}: in the tree twice`);
    seen.add(n);
    if (ed.doc.byId.get(n.id) !== n)
      say(`${path}: byId does not hold node ${n.id}`);
    for (const slot of n.slots) {
      if (slot.owner !== n) say(`${path}.${slot.name}: slot owner wrong`);
      slot.nodes.forEach((c, i) => {
        // (a root has no parent and no slot of its own: the state's program node and slot are found with `parentOf` / `slotOf`)
        const top = n.kind === "program";
        if (
          (top
            ? c.parent !== null || c.slot !== null
            : c.parent !== n || c.slot !== slot) ||
          (top && ed.slotOfNode(c) !== slot) ||
          (top && ed.parentOfNode(c) !== n)
        )
          say(`${path}.${slot.name}[${i}]: parent/slot link wrong`);
        links(c, `${path}.${slot.name}[${i}]`);
      });
    }
  };
  links(prog, "program");
  for (const n of ed.renderer.selected())
    if (ed.doc.byId.get(n.id) !== n)
      say(`node ${n.id} is selected but no longer in the tree`);
  if (ed.doc.byId.size !== seen.size)
    say(`byId holds ${ed.doc.byId.size} nodes, the tree has ${seen.size}`);

  const decos: { from: number; to: number; node: BNode }[] = [];
  state.field(inner.field).decos.between(0, state.doc.length, (from, to, d) => {
    decos.push({ from, to, node: widgetNode(d) });
  });
  for (const d of decos)
    if (!roots.some((r) => r.id === d.node.id))
      say(`a decoration for node ${d.node.id}, which is not a root`);
  const vp = ed.view.viewport;
  const on = inner.blockMode();
  let freshR: Renderer | null = null;
  for (const r of roots) {
    const mine = decos.filter((d) => d.node.id === r.id);
    if (r.kind === "error" || !drawn(r)) {
      if (mine.length) say(`error root ${r.id} has a decoration`);
      continue;
    }
    if (mine.length !== 1) {
      say(`root ${r.id} [${r.from},${r.to}) has ${mine.length} decorations`);
      continue;
    }
    if (mine[0].from !== r.from || mine[0].to !== r.to)
      say(
        `root ${r.id}: decoration [${mine[0].from},${mine[0].to}), node [${r.from},${r.to})`
      );
    if (!ed.renderer.has(r)) {
      if (on && r.from >= vp.from && r.to <= vp.to)
        say(`root ${r.id} is in the viewport and has no element`);
      continue;
    }
    const el = ed.renderer.element(r);
    if (on && r.from >= vp.from && r.to <= vp.to && !el.isConnected)
      say(
        `root ${r.id} is in the viewport and its element is not in the document`
      );
    if (!freshR) {
      freshR = new Renderer(ed.language);
      freshR.slotOf = ed.renderer.slotOf;
      freshR.attached = ed.renderer.attached;
      freshR.isAttached = ed.renderer.isAttached;
      freshR.adoptSelection(ed.renderer);
    }
    // (an open edit box, or the refusal under it, is in the block's DOM and not in a fresh drawing)
    if (el.querySelector(".blocks-edit")) continue;
    // (the popup of the focused block's comment may be held at the bottom edge: that is where it is, not what is drawn)
    const held = Array.from(el.querySelectorAll(".blocks-comment-above"));
    held.forEach((h) => h.classList.remove("blocks-comment-above"));
    const same = freshR.element(r).isEqualNode(el);
    const why = same ? "" : domDiff(el, freshR.element(r));
    held.forEach((h) => h.classList.add("blocks-comment-above"));
    if (!same)
      say(`root ${r.id}: its DOM is not what a fresh drawing gives (${why})`);
  }
  return problems;
}

/** the queries of the structured mode's presentation, for the editor `get()` returns (read at call time) */
/**
 * Block mode: a selection a page dispatches (one with no `userEvent`: not CodeMirror's own, from the mouse, the keys or undo) that is
 * exactly whole blocks selects them, as `toggleSelect` does, each with what is inside it. Every range must be a block or a run of
 * siblings; any other selection moves CodeMirror's selection only, and the selected blocks stay as they are.
 */
function selectWholeBlocks(host: Host): Extension {
  return EditorState.transactionExtender.of((tr) => {
    const s = tr.startState;
    if (
      !tr.selection ||
      tr.docChanged ||
      tr.annotation(Transaction.userEvent) !== undefined ||
      s.field(modeField).mode !== "blocks" ||
      tr.effects.some((e) => e.is(setMode)) ||
      !host.ready()
    )
      return null;
    const ids = new Set<number>();
    for (const r of tr.selection.ranges) {
      const nodes = r.empty ? null : blocksCovering(host, s, r.from, r.to);
      if (!nodes) return null;
      for (const n of nodes)
        walk(n, (m) => {
          if (m.kind !== "error") ids.add(m.id);
        });
    }
    return { effects: setSelection.of(ids) };
  });
}
/** the blocks whose text is exactly [from, to): one (the outermost of that range) or a run of siblings, with or without their comments */
function blocksCovering(
  host: Host,
  s: EditorState,
  from: number,
  to: number
): BNode[] | null {
  let one: BNode | null = null;
  for (let n = host.nodeAt(s, from); n; n = host.parentOf(s, n))
    if (n.from === from && n.to === to && n.kind !== "program") one = n;
  const nodes = one ? [one] : wholeNodes(host, s, from, to);
  return nodes?.every((n) => n.kind !== "error" && !host.attached(n))
    ? nodes
    : null;
}
function structureHost(get0: () => EditorInternals | undefined): Host {
  const get = (): EditorInternals => get0() as EditorInternals;
  const host: Host = {
    attached: (n) => get().isAttachedComment(n),
    closed: (s, n) => structured.isClosed(host, s, n),
    foldKey: (s) => structured.foldKeyOf(s),
    refuse: (event, text) => {
      get().sound("beep", event);
      get().say(text);
    },
    ready: () => {
      const e = get0();
      return !!e && internals.has(e);
    },
    nodeAt: (s, pos) => nodeAt(get(), s, pos),
    rangeOf: (s, n) => rangeOf(get(), s, n),
    parentOf: (s, n) => parentOf(get(), s, n),
    slotOf: (s, n) => slotOf(get(), s, n),
    roots: (s) => treeOf(get(), s),
    label: (n) => {
      const row = get().options.table.nodes[n.rowKey ?? ""];
      return n.kind === "error" ? "unparsed text" : (row?.label ?? n.kind);
    },
    describe: (n) => get().language.describe(n),
    errors: (s, from, to) => errorRangesIn(get(), s, from, to),
  };
  return host;
}
/** the error ranges of `state` that touch [from, to]: the parser's unparsed ranges, and the error nodes of the roots there (range-limited: only roots that touch the range are walked) */
export function errorRangesIn(
  ed: EditorInternals,
  state: EditorState,
  from: number,
  to: number
): [number, number][] {
  const v = lstate(ed, state);
  const out: [number, number][] = [];
  for (const [a, b] of v.errs) if (b >= from && a <= to) out.push([a, b]);
  let lo = 0;
  let hi = v.roots.length - 1;
  let i = v.roots.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (v.starts.startOf(mid) + (v.roots[mid] as BlockNode).t < from)
      lo = mid + 1;
    else {
      i = mid;
      hi = mid - 1;
    }
  }
  const walk = (n: BNode, start: number): void => {
    const b = n as BlockNode;
    if (n.kind === "error") out.push([b.f + start, b.t + start]);
    for (const sl of n.slots) for (const c of sl.nodes) walk(c, start);
  };
  for (; i < v.roots.length; i++) {
    const start = v.starts.startOf(i);
    if (start > to) break;
    walk(v.roots[i], start);
  }
  return out;
}
/** is `pos` in code, a string or a comment, by the Lezer tree (point queries only) */
function lexicalAt(
  ed: EditorInternals,
  state: EditorState,
  pos: number
): Lexical {
  const doc = state.doc;
  for (
    let n = lstate(ed, state).tree.resolveInner(pos, -1) as SyntaxNode | null;
    n;
    n = n.parent
  ) {
    const name = n.name;
    if (/Comment/.test(name)) {
      // (a line comment holds the end of its line; a block comment does not hold its end)
      if (n.from < pos && (pos < n.to || (pos === n.to && !/Block/.test(name))))
        return "comment";
    } else if (/String/.test(name)) {
      if (n.from < pos && pos < n.to) return "string";
      // (an unterminated string holds its end)
      if (pos === n.to && n.to - n.from < 2) return "string";
      if (
        pos === n.to &&
        doc.sliceString(n.to - 1, n.to) !== doc.sliceString(n.from, n.from + 1)
      )
        return "string";
    }
  }
  return "code";
}
/** the structured mode's pure reads, bound to an editor: each is a function of a state and a position */
export function structureOf(ed: EditorInternals) {
  const h = structureHost(() => ed);
  return {
    host: h,
    pathLabels: (s: EditorState, pos: number) =>
      structured.pathLabels(h, s, pos),
    highlightRange: (s: EditorState, pos: number) =>
      structured.highlightRange(h, s, pos),
    bracketPairs: (s: EditorState, pos: number) =>
      structured.bracketPairs(h, s, pos),
    announcement: (s: EditorState, pos: number, to?: number) =>
      structured.announcement(h, s, pos, to),
    foldAtLine: (s: EditorState, lineStart: number) =>
      structured.foldAtLine(h, s, lineStart),
    errors: (s: EditorState, from = 0, to = s.doc.length) =>
      h.errors(s, from, to),
    /** how many parse errors the state has (what the typing filter compares; O(1)) */
    errorCount: (s: EditorState) => lstate(ed, s).errs.length,
  };
}
