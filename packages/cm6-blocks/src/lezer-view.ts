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
  Compartment,
  EditorSelection,
  EditorState,
  Extension,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import {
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
import type { SyntaxNode } from "@lezer/common";
import { walk } from "./doc";
import { aliveIds, idStateFields, setSelection } from "./id-state";
import { wholeNodes } from "./structured-motion";
import { modeField, setMode, type Mode } from "./mode-state";
import { setSoundsOn, soundField, soundsInitially } from "./sound-state";
import { userMarks } from "./user-marks";
import { BLOCK_MODE_NOTES, forwardView, ViewSurface } from "./view-surface";
import {
  BlockTable,
  fillTemplate,
  LezerLanguage,
  lezerLanguage,
  localesOf,
  localized,
  removeChanges,
  separatorFor,
  joinItems,
  terminatorOf,
  keyOfNode,
} from "./lezer";
import { Renderer } from "./render";
import { createHeights, type HeightStats } from "./heights";
export type { HeightStats } from "./heights";
/** the classes a drag puts on the editor (interact.ts): kept when CodeMirror writes its class attribute again */
const DRAG_CLASSES = ["blocks-dragging", "blocks-touch-drag"];
import {
  createTreeState,
  drawn,
  isTop,
  widgetNode,
  type LState,
  type PatchList,
} from "./tree-state";
import { allowStale, supersede } from "./stale";
export { allowStale, staleReads } from "./stale";
import { createChanges } from "./changes";
import { createFocusGuard, type FocusGuard } from "./focus-guard";
import { createAnnouncer, describeChange } from "./announce";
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
import { BlockNode } from "./node";
import {
  errorOf,
  RECENT_MS,
  watchUncaught,
  createErrorNotice,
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
  /** the roots CodeMirror does not draw are given their estimates again: after a finger's drag, whose grown gaps it measured (heights.ts `seed`) */
  reseedHeights(): void;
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
  const heights = createHeights({
    gone: () => gone,
    isBlockMode: () => isBlockMode(),
    roots: () => liveValue().roots,
    byId: (id) => byId(id),
    drawn,
    isTop,
    renderer,
  });
  /** the tree of the state the editor was made with, until it has a view */
  const treeState = createTreeState({
    options,
    parser,
    table,
    language,
    renderer,
    text,
    view: () => view,
    focusDrawn: (n) => ed.focusDrawn(n),
  });
  const {
    field,
    stats,
    programId,
    doc,
    liveValue,
    curText,
    byId,
    lookup,
    current,
    parentOfN,
    slotOfN,
    logTarget,
    focusFound,
    foldable,
    commentOf,
    commentsOf,
    groupOf,
    isAttached,
    ownerOf,
    strayRemoval,
    tailOf,
    notStale,
  } = treeState;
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
  /** keeps the focus in the editor when CodeMirror takes the focused block out of the page (focus-guard.ts); made once the view exists */
  let focusGuard: FocusGuard | null = null;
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
      focusGuard?.afterUpdate();
      if (u.heightChanged || u.viewportChanged) heights.checkLater();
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
    // (a drag puts its classes on the editor itself (interact.ts): CodeMirror writes the whole class attribute again when its own classes
    // change, as when the editor takes the focus, and dropped them in the middle of a finger's drag. The gaps it had grown to a finger's size
    // shrank back 23 ms after they grew, and the line heights it had just measured were wrong twice: soak seed 1202, a long press whose
    // measure loop gave up. The classes the editor has when CodeMirror writes are kept)
    EditorView.editorAttributes.of((v) => ({
      class: DRAG_CLASSES.filter((c) => v.dom.classList.contains(c)).join(" "),
    })),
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
  const {
    changeFor,
    ownLineChange,
    topLevelChange,
    blankOf,
    isBlank,
    indentAt,
    literalLines,
    dedent,
    reindent,
    replaceChange,
    isWhitespaceAt,
    atChange,
    emptiedLists,
    mergeChanges,
    pasteSpot,
    rootPasteChange,
    isLineComment,
    lineBefore,
  } = createChanges({
    table,
    language,
    text: currentText,
    docLength: () => view.state.doc.length,
    roots: () => liveValue().roots,
    topSlot: () => liveValue().prog.slots[0],
    parentOf: (n) => parentOfN(n),
    slotOf: (n) => slotOfN(n),
    groupOf: (n) => groupOf(n),
    tailOf: (n) => tailOf(n),
  });
  /** Nodes are only good until the next change that rebuilds their root: refuse a stale one (throws). */
  const live = (n: BNode): void => {
    const now = byId(n.id);
    if (!now)
      throw new Error(
        `node ${n.id} (${n.kind}) is no longer in the tree: look it up again after an edit`
      );
    notStale(n, now);
  };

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
  const sortedNodes = (ns: BNode[]): BNode[] =>
    ns.sort((a, b) => a.from - b.from || a.to - b.to);
  const recorder = createRecorder(text, options.activityLimit ?? DEFAULT_LIMIT);
  /** are sounds on? (the state's field; the option, before there is a view) */
  const soundOn = (): boolean =>
    view ? view.state.field(soundField) : options.sounds !== false;
  const defaultPlayer: SoundPlayer = browserPlayer();

  /* ---- announcements: a live region beside the editor (announce.ts) */
  const announcer = createAnnouncer(parent, (raw) => phrase(msg, raw));
  const { said, say, sayLater, unqueue } = announcer;

  /** how deep a block is: 1 for a top-level one */
  const levelOf = (n: BNode): number => {
    let c = 0;
    for (let p: BNode | null = n; p && p.kind !== "program"; p = parentOfN(p))
      c++;
    return c;
  };

  const notices = createErrorNotice({
    parent,
    report: () => errorReport(),
    onReport: options.onReport,
    reportRepo: options.reportRepo,
    say: (text) => say(text),
  });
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
    notices.show(error);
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
    heights.remeasure();
    heights.checkAfresh();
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
    remeasureHeights: () => heights.remeasure(),
    reseedHeights: () => {
      heights.seed(liveValue().roots);
      heights.remeasure();
    },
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
      heights.remeasure();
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
      heights.remeasure();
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
      heights.remeasure();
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
    heightStats: () => heights.stats(),
    destroy() {
      gone = true;
      stopWatching?.();
      notices.remove();
      announcer.destroy();
      interaction.detach();
      heights.destroy();
      sizeWatch?.disconnect();
      resizeWin?.removeEventListener("resize", onResize);
      for (const off of ownListeners.splice(0)) off();
      view.destroy();
    },
  };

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
        heights.checkLater();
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
            done.push(describeChange(t, before, msg));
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
  heights.attach(view);
  treeState.releaseCreated();
  renderer.attach({
    state: () => view.state,
    dispatch: (effect) => {
      if (!gone) view.dispatch({ effects: effect });
    },
    resolve: (id, st) =>
      lookup((st ?? view.state).field(field), id) ?? undefined,
    roots: () => liveValue().roots,
  });
  focusGuard = createFocusGuard({
    view,
    renderer,
    listen,
    gone: () => gone,
    blockMode: isBlockMode,
    held: () => holdFocus,
    lastId: () => lastId,
    byId,
    hiddenByFold,
    isAttached,
    isDrawn,
    restored: () => void stats.focusRestores++,
  });
  injectSheets(view.dom, table);
  // the end of a press or a drag lays the blocks out again (the gap under the mouse goes) after CodeMirror's last measure of the drag, and a
  // size that went down and up again between two frames is reported by no observer: the heights are compared with the lines once it is over
  for (const type of ["pointerup", "pointercancel", "mouseup", "touchend"])
    listen(
      view.dom,
      type,
      () => {
        heights.checkAfresh();
      },
      true
    );
  // a window resize or a page zoom wraps lines differently (a wrapped line gets taller or shorter) without any editor update: the heights
  // are read again and compared with the page, with a second look after the browser has settled
  const onResize = (): void => heights.afterResize();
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
    view.dom.ownerDocument,
    "mouseup",
    (() => (mouseHeld = false)) as EventListener,
    true
  );
  // the next key or touch of the pointer settles which block an edit left focused (a redo goes back to it)
  for (const type of ["keydown", "pointerdown", "mousedown", "touchstart"])
    listen(view.dom, type, settleHistoryFocus as EventListener, true);
  // the API entry points that change something are logged as actions of their own when called by a page or a test (inside a key or a mouse
  // handler they are part of that action)
  /**
   * The public methods that are more than their implementation, in one table. `act`: the call is recorded in the activity log as an action
   * (`ed.act`): the action's name, the block it is about and its detail, each worked out from the call's arguments. `blockOnly`: the method
   * throws in text mode (the old editor's rule); `inAnyMode` gives the method without that check.
   */
  type Wrap = {
    act?: {
      action: (...a: never[]) => string;
      target: (...a: never[]) => BNode | null;
      detail?: (...a: never[]) => Record<string, unknown> | undefined;
    };
    blockOnly?: true;
  };
  const act = (
    action: (...a: never[]) => string,
    target: (...a: never[]) => BNode | null,
    detail?: (...a: never[]) => Record<string, unknown> | undefined
  ): Wrap => ({ act: { action, target, detail } });
  const called = (s: string) => () => s;
  const none = (): null => null;
  const node = (n: BNode): BNode => n;
  const first = (ns: BNode[]): BNode | null => ns[0] ?? null;
  const templateName = (n: string) => ({ name: n });
  const WRAPS: [keyof EditorInternals, Wrap][] = [
    [
      "insertTemplate",
      act(
        called("template"),
        (_n: string, anchor?: BNode | null) => anchor ?? null,
        templateName
      ),
    ],
    [
      "insertTemplateAt",
      act(
        called("templateAt"),
        (
          _n: string,
          t: { slot: Slot; index: number } | { blank: BNode } | { at: number }
        ) => ("at" in t ? null : "blank" in t ? t.blank : t.slot.owner),
        templateName
      ),
    ],
    [
      "setMode",
      act(called("mode"), none, (mode: Mode | boolean) => ({
        mode: asMode(mode),
      })),
    ],
    [
      "collapse",
      act((_n: BNode, on: boolean) => (on ? "collapse" : "expand"), node),
    ],
    [
      "collapseAll",
      act((on: boolean) => (on ? "collapseAll" : "expandAll"), none),
    ],
    [
      "collapseRoot",
      act(
        (_n: BNode, on: boolean) => (on ? "collapseRoot" : "expandRoot"),
        node
      ),
    ],
    ["toggleSelect", act(called("toggleSelect"), node)],
    ["clearSelection", act(called("clearSelection"), none)],
    ["insertText", act(called("insertText"), (s: Slot) => s.owner)],
    ["removeNode", act(called("removeNodes"), node)],
    ["removeNodes", act(called("removeNodes"), first)],
    ["replaceText", act(called("replaceText"), node)],
    ["pasteText", act(called("pasteText"), (n: BNode | null) => n)],
    ["pasteTexts", act(called("pasteTexts"), (n: BNode | null) => n)],
    ["replaceWithTexts", act(called("replaceWithTexts"), node)],
    ["moveNodes", act(called("moveNodes"), first)],
    ["moveNode", act(called("moveNodes"), node)],
    ["setComment", act(called("setComment"), node)],
    ["roots", { blockOnly: true }],
    ["focusedNode", { blockOnly: true }],
    ["selection", { blockOnly: true }],
    ["selectedBlocks", { blockOnly: true }],
  ];
  const unguarded: Record<string, () => unknown> = {};
  for (const [key, w] of WRAPS) {
    const methods = ed as unknown as Record<
      string,
      (...a: unknown[]) => unknown
    >;
    const orig = methods[key];
    if (w.act) {
      const { action, target, detail } = w.act as unknown as {
        action: (...a: unknown[]) => string;
        target: (...a: unknown[]) => BNode | null;
        detail?: (...a: unknown[]) => Record<string, unknown> | undefined;
      };
      const bound = orig.bind(ed);
      methods[key] = (...a: unknown[]) =>
        ed.act(action(...a), target(...a), detail?.(...a), () => bound(...a));
    }
    if (w.blockOnly) {
      unguarded[key] = orig as () => unknown;
      methods[key] = () => {
        if (!isBlockMode())
          throw new Error(`${key}() is only available in block mode`);
        return orig();
      };
    }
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
    heights.remeasure();
    heights.checkLater();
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
    forceState: (v) => treeState.setForced(v),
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

/** what the checker (check.ts) reads that the editor keeps to itself: the tree's field and whether blocks are showing */
export function checkerAccess(ed: EditorInternals): {
  field: StateField<LState>;
  blockMode: () => boolean;
} {
  return internals.get(ed) as {
    field: StateField<LState>;
    blockMode: () => boolean;
  };
}

/** is this root drawn as a widget (not an error, not an empty root)? */
export { drawn as isDrawnRoot, widgetNode };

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
