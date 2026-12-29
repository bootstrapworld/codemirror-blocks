/*
 * The public API of the editor: what stays stable from 1.0 (doc/api-audit.md). The editor object has more than this (`EditorInternals` in
 * lezer-view.ts), which the editor's own parts and its tests use and which may change at any time.
 */
import type { EditorState, Extension, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { Parser } from "@lezer/common";
import type { BlockTable } from "../language/lezer";
import type { EditorLocale } from "../feedback/messages";
import type { ErrorReport } from "../feedback/error-report";
import type { SoundPlayer } from "../feedback/sound";
import type { Mode } from "./mode-state";
import type { ViewSurface } from "./view-surface";
import type {
  ReadonlyNode as BNode,
  ReadonlySlot as Slot,
} from "../model/types";

/** a language: a parser and its table, as `lezerLanguage` makes it */
export interface LezerLanguage {
  readonly table: BlockTable;
  /** the top-level blocks of `text`; throws if it does not parse */
  parse(text: string, offset?: number): BNode[];
  /** the text of a node that is not in a document yet */
  print(node: BNode): string;
  blank(): BNode;
  /** what a screen reader says of the node */
  describe(node: BNode): string;
}

/** a block, or its `id` (which stays the same across edits, where a node held from before an edit has its old offsets) */
export type NodeRef = BNode | number;

export interface BlockEditorOptions {
  parser: Parser;
  table: BlockTable;
  /** CodeMirror 6's own configuration (an alternative to the arguments `parent` and `text`): where the editor goes; the program text (`doc`); the extensions the page adds (keymaps, decorations, themes, `lineNumbers()`, ...); see `ed.reconfigure` */
  parent?: HTMLElement | ShadowRoot;
  doc?: string | Text;
  extensions?: Extension;
  /** the editor's words in other spoken languages, by code ("es"): packs that are optional packages; see `EditorLocale`. `locale` picks one, `ed.setLocale` changes it */
  editorLocales?: Record<string, EditorLocale>;
  /** the spoken language to start in: a code of the table's `locales` (default: the table's `defaultLocale`, else its own words) */
  locale?: string;
  /** start with every block collapsed */
  collapseAll?: boolean;
  /**
   * A block drag let go outside this editor, over nothing of it: another editor, a console, a text field. Called with the source text of the
   * dragged blocks (several: one per line) and where the pointer was. The blocks stay where they are (the page copies them); what a drop
   * there means is the page's: write the text into another editor, say. Without this option such a drop does nothing.
   */
  onDropOutside?: (drop: {
    text: string;
    x: number;
    y: number;
    event: PointerEvent;
  }) => void;
  /** Shift-Tab on a block calls this (the old editor moves the focus to its toolbar); without it the key does what the browser does */
  focusToolbar?: () => void;
  /** sounds (the old editor's beep and wrap sound) are played; false: none (also `ed.setSounds`). Default true */
  sounds?: boolean;
  /** what plays a sound; the default is the browser's Audio (sound.ts). A test passes one that records what was asked for which event */
  playSound?: SoundPlayer;
  /**
   * The error notice's report form. NOTHING is sent by the editor. The form shows the report text (the error, the program,
   * the activity log, the browser) for the person to copy; if `onReport` is given, it also has a "Send" button that calls it with the report.
   * Like the old editor's, the form also has a button that opens a new issue of the project's GitHub in a tab, the report in its body
   * (`reportRepo`): the person reads it there and submits it, or closes the tab; the editor sends nothing itself.
   */
  onReport?: (report: ErrorReport) => void;
  /** the GitHub repository ("owner/name") that the report form's "Open a GitHub issue" button opens a new issue in; false: no such button. Default: this project's */
  reportRepo?: string | false;
  /** called whenever the notice is raised, before the person does anything (a page that logs errors; the old editor's `setLogReporter`) */
  onError?: (error: unknown, report: ErrorReport) => void;
  /**
   * Watch the window for uncaught errors and unhandled rejections, and show the notice for one that comes within 2 seconds of something done to
   * the editor (the old editor's rule, and its default: it watched always). The errors are not swallowed: the browser reports them as usual.
   * `false` installs no listener. The watcher goes away with `ed.destroy()`.
   */
  watchUncaughtErrors?: boolean;
}

export interface BlockEditor extends ViewSurface {
  readonly view: EditorView;
  /** replace the extensions the page gave (the option `extensions`) with `extensions`, as `Compartment.reconfigure` does */
  reconfigure(extensions: Extension): void;
  roots(): BNode[];
  /** the parent / slot of a node in the state the view holds (a root's are the state's program node and its slot) */
  parentOfNode(n: NodeRef): BNode | null;
  slotOfNode(n: NodeRef): Slot | null;
  /** the templates of the language (the table's), in the order written */
  templates(): { name: string; kind: string; stmt: boolean }[];
  /**
   * Write template `name` after `anchor` (or the nearest ancestor that sits in a list that takes it),
   * else at the end of the program. Holes are the language's blank. Returns the first hole (or the
   * new block), also focused with its edit box open. Null where words would be in no block afterwards: nothing changes, the editor
   * beeps and says so.
   */
  insertTemplate(name: string, anchor?: NodeRef | null): BNode | null;
  /** start dragging template `name` from the toolbar: call from a `pointerdown` on a toolbar button; the block goes where the pointer is let go over a gap or a blank (a press that does not move is left to the button's own click) */
  beginTemplateDrag(e: PointerEvent, name: string): void;
  /** edit a leaf in place (its box); `typed` starts the text with that key */
  edit(node: NodeRef, typed?: string): void;
  /** put the focus back in the editor, after a trip to the toolbar: on the block that had it last, else the first one */
  focusEditor(): void;
  /** the block that had focus last (it may have lost it to a toolbar), if it is still in the tree */
  lastFocused(): BNode | null;
  /**
   * The current version of a node or a slot you hold (or of those in an array or in a plain object): an edit gives the blocks that it
   * moves a new copy, so what was held before it has the old offsets. The same id is the same block; one that is gone comes back as it was.
   */
  latest<T>(x: T): T;
  /** insert source text `snippet` as element `index` of a list slot (a text change, one undo step) */
  insertText(slot: Slot, index: number, snippet: string): void;
  /**
   * remove several nodes (none inside another) in ONE text change, one undo step. Where what is left would not parse, a sign beside a node goes
   * with it or the blank is left in its place; when that does not help either, nothing changes: the editor beeps and says so
   */
  removeNodes(nodes: NodeRef[], withComments?: boolean): void;
  /** the selected blocks (Space), in document order, each with the blocks inside it (like the old editor's selection set) */
  selection(): BNode[];
  /** the selected blocks that have no selected ancestor, in document order: what Delete, cut, copy and drag use */
  selectedBlocks(): BNode[];
  /**
   * Space: select the block (and everything inside it) or, if it is selected, unselect it, what is inside it and its
   * ancestors. Selecting a block inside a selected one is refused ("refused"; the old editor beeps and says so);
   * selecting a block that holds selected ones takes them over.
   */
  toggleSelect(node: NodeRef): "selected" | "unselected" | "refused";
  clearSelection(): void;
  /** the comment block that goes with a block (directly above it, or after it on its line), if any */
  commentOf(node: NodeRef): BNode | null;
  /** all the comments that go with a block, in the order of the text (one above it, and one after it on its line): `commentOf` is the first */
  commentsOf(node: NodeRef): BNode[];
  /**
   * set the words of the comment of a block: writes a line comment above it if there is none; empty text removes the comment. `which` is
   * the comment's place in `commentsOf(node)`, for a block with several (default: the first)
   */
  setComment(node: NodeRef, words: string, which?: number): void;
  /** collapse (only the head and an ellipsis are drawn; the inside is not reachable) or expand a compound block; the text is untouched */
  collapse(node: NodeRef, on: boolean): void;
  /** collapse / expand every block */
  collapseAll(on: boolean): void;
  /** collapse / expand a root and everything inside it */
  collapseRoot(root: NodeRef, on: boolean): void;
  setSounds(on: boolean): void;
  soundsOn(): boolean;
  /** announce `text` to a screen reader (a live region next to the editor); also kept in `said` */
  say(text: string): void;
  /** the code of the spoken language the editor is in ("en", or one of the table's `locales`) */
  locale(): string;
  /** the spoken languages the table has, the table's own first: `{ code, name }` each */
  locales(): { code: string; name: string }[];
  /**
   * Say the editor in another of the table's locales: what each block says of itself, the editor's announcements and refusals, the
   * explanation of a parse error. The text, the blocks, the history and the selection are not touched. False for a code the table has not.
   */
  setLocale(code: string): boolean;
  /**
   * An error: a dismissible notice (its sentence is a role="alert") next to the editor, spoken once while it shows, with a "Report this problem" button that opens the
   * report form (see `InternalOptions.onReport`). The error is also written to the console. An action of the editor that meets an error calls this
   * (a key), and so does the watcher of uncaught errors.
   */
  reportError(error: unknown): void;
  /** the report the form shows: the latest error (or `error`), the document, the activity log; null if there has been no error */
  errorReport(error?: unknown): ErrorReport | null;
  /**
   * The summary of the program, the old editor's words: "At the top level, this program contains 2 function definitions and 1 call." (each kind
   * named by its table row's `label`, in the order the kinds first appear); null when there is nothing in it. Comments never count. Works in both modes.
   */
  summarizeProgram(): string | null;
  /** say the summary of the program (a live region, also in `said`); false when there is nothing to say. The first time blocks are drawn it is said by itself */
  sayProgramSummary(): boolean;
  /** what the old editor says for "Read Ancestors": the block's description, then each ancestor's, "inside", with its level; null at the top level (it beeps) */
  readAncestors(node: NodeRef): string | null;
  /** what it says for "Read Children": the descriptions of the children, comments left out, joined with commas ("no children" for none) */
  readChildren(node: NodeRef): string;
  /** the summary of one block: what a screenreader says of it, and where it is ("call with 2 arguments, at level 2") */
  summarizeBlock(node: NodeRef): string;
  /**
   * Move several blocks (none inside another) to a gap, in document order: ONE text change, one undo step. A drag leaves the line a top-level
   * block was on, blank, as the old editor does; the keys (`closeLine`) take the line with the block. The program may no longer parse afterwards;
   * where words of it would be in no block, nothing changes: the editor beeps and says so.
   */
  moveNodes(
    nodes: NodeRef[],
    target: { slot: Slot; index: number } | { blank: NodeRef } | { at: number },
    closeLine?: boolean
  ): void;
  /** replace the text of a node */
  replaceText(node: NodeRef, snippet: string): void;
  /** the source text of a block, its later lines moved left by the indentation of its first line (what the clipboard holds); `withComment`: with the comment that goes with it, on a line above */
  copyText(node: NodeRef, withComment?: boolean): string;
  /**
   * Write source text `text` (or several blocks' texts, in one undo step) after `anchor` (in the nearest list that holds it; replacing `anchor` if it is a blank; at
   * the end of the program when there is no anchor). The new block is focused. Returns it, if found.
   */
  pasteText(
    anchor: NodeRef | null,
    text: string | string[],
    before?: boolean
  ): BNode | null;
  /** is this block a hole (a blank): what a drop or a paste replaces */
  isBlank(node: NodeRef): boolean;
  /** how many parse errors the text has now */
  errorCount(state?: EditorState): number;
  focusNode(node: NodeRef): void;
  focusedNode(): BNode | null;
  /**
   * The mode: "blocks" (the program drawn as blocks over the text), "text" (plain CodeMirror text, no block layer, no block keys) or "structured"
   * (stage A of doc/experiments/cm6-plain-mode.md: the middle state, which for now behaves exactly like text; it needs no parse). `setMode` switches at
   * once, with no animation (`mountModeToggle` of mode.ts has the animated switch and the button). Going to blocks needs text that parses: a text with
   * a parse error stays in text mode, and the answer is the message that says why (null when the mode is the one asked for). Focus and scroll position
   * are kept; going back to blocks after the text was edited in text mode starts the undo history over (the old editor's rule).
   */
  setMode(mode: Mode | boolean): string | null;
  readonly mode: Mode;
  /** why the text cannot be shown as blocks now (the parser's message), or null when it can */
  modeProblem(): string | null;
  /** `fn` is called after each switch of the mode; returns the function that stops it */
  onModeChange(fn: (mode: Mode) => void): () => void;
  /** forget the undo and redo history (the text stays) */
  clearHistory(): void;
  destroy(): void;
}
