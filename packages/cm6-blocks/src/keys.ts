/*
 * EXPERIMENT. The keys of the editor, as DATA: one table says which key is which command, what it is called, and how it is
 * written for a person. `interact.ts` finds the command of a key press here and has one handler for each command (its type is
 * `Record<Command, ...>`, so a command without a handler does not compile), and the help dialog is made from the same table:
 * neither can fall behind the other.
 */

export type Command =
  | "clearSelection"
  | "editComment"
  | "help"
  | "focusToolbar"
  | "collapseAll"
  | "foldBlock"
  | "unfoldBlock"
  | "expandAll"
  | "collapseRoot"
  | "expandRoot"
  | "editAll"
  | "undo"
  | "redo"
  | "paste"
  | "pasteBefore"
  | "insertBefore"
  | "insertAfter"
  | "jumpToRoot"
  | "readChildren"
  | "toggleSelection"
  | "readAncestors"
  | "first"
  | "last"
  | "next"
  | "previous"
  | "expandOrChild"
  | "collapseOrParent"
  | "grow"
  | "shrink"
  | "extendNext"
  | "extendPrevious"
  | "selectSiblings"
  | "delete"
  | "enter"
  | "typeIntoHole"
  | "copy"
  | "cut"
  | "search"
  | "searchNext"
  | "searchPrevious"
  | "nextSearchType"
  | "previousSearchType";

export interface KeySpec {
  command: Command;
  /** what the help says it does */
  description: string;
  /** how it is written, `Mod` being Cmd on a Mac and Ctrl elsewhere */
  keys: string[];
  /** does this key press mean the command? (the first entry of the table that says yes wins) */
  test(e: KeyboardEvent, mac: boolean): boolean;
}

/** CodeMirror's fold keys: Ctrl-Shift-[ / ] (Cmd-Alt-[ / ] on a Mac) at the caret, Ctrl-Alt-[ / ] for all (US layout: the key is "[" or
 * "{" with Shift, and `code` is the fallback) */
const bracket = (e: KeyboardEvent, open: boolean): boolean =>
  open
    ? e.key === "[" || e.key === "{" || e.code === "BracketLeft"
    : e.key === "]" || e.key === "}" || e.code === "BracketRight";
const foldAtCaret = (e: KeyboardEvent, open: boolean): boolean =>
  bracket(e, open) &&
  ((e.metaKey && e.altKey && !e.ctrlKey && !e.shiftKey) ||
    // (Ctrl-Shift-] is already "edit the comment" here, so only the fold side has the Ctrl-Shift form)
    (open && e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey));
const foldAll = (e: KeyboardEvent, open: boolean): boolean =>
  bracket(e, open) && e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey;

const mod = (e: KeyboardEvent): boolean => e.ctrlKey || e.metaKey;
/** no Ctrl, Cmd, Alt or Shift */
const plain = (e: KeyboardEvent): boolean =>
  !mod(e) && !e.altKey && !e.shiftKey;
/** Alt alone (no Ctrl, Cmd or Shift) */
const altOnly = (e: KeyboardEvent): boolean =>
  e.altKey && !mod(e) && !e.shiftKey;
/** Ctrl and Alt (no Cmd, no Shift) */
const ctrlAlt = (e: KeyboardEvent): boolean =>
  e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey;
const shiftCtrlAlt = (e: KeyboardEvent): boolean =>
  e.ctrlKey && e.altKey && e.shiftKey && !e.metaKey;
/** Cmd or Ctrl (the platform's), no Alt */
const pmod = (e: KeyboardEvent): boolean => mod(e) && !e.altKey;

export const KEYS: KeySpec[] = [
  {
    command: "clearSelection",
    description: "Clear the selection",
    keys: ["Escape", "Alt-Q"],
    test: (e) =>
      e.key === "Escape" || (e.altKey && !mod(e) && e.code === "KeyQ"),
  },
  {
    command: "editComment",
    description: "Edit the comment of the block",
    keys: ["Shift-Ctrl-]"],
    test: (e) =>
      e.ctrlKey &&
      e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      (e.code === "BracketRight" || e.key === "}" || e.key === "]"),
  },
  {
    command: "help",
    description: "Show this list of keys",
    keys: ["Shift-Ctrl-/"],
    test: (e) =>
      e.ctrlKey &&
      e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      (e.code === "Slash" || e.key === "?" || e.key === "/"),
  },
  {
    command: "focusToolbar",
    description: "Move the focus to the toolbar (Tab there comes back)",
    keys: ["Shift-Tab"],
    test: (e) => e.key === "Tab" && e.shiftKey && !mod(e) && !e.altKey,
  },
  {
    command: "collapseRoot",
    description: "Collapse the current top-level block and what is in it",
    keys: ["Shift-Alt-Left"],
    test: (e) => !mod(e) && e.shiftKey && e.altKey && e.key === "ArrowLeft",
  },
  {
    command: "expandRoot",
    description: "Expand the current top-level block and what is in it",
    keys: ["Shift-Alt-Right"],
    test: (e) => !mod(e) && e.shiftKey && e.altKey && e.key === "ArrowRight",
  },
  {
    command: "collapseAll",
    description: "Collapse all blocks",
    keys: ["Shift-Left", "Ctrl-Alt-["],
    test: (e) =>
      (!mod(e) && e.shiftKey && !e.altKey && e.key === "ArrowLeft") ||
      foldAll(e, true),
  },
  {
    command: "expandAll",
    description: "Expand all blocks",
    keys: ["Shift-Right", "Ctrl-Alt-]"],
    test: (e) =>
      (!mod(e) && e.shiftKey && !e.altKey && e.key === "ArrowRight") ||
      foldAll(e, false),
  },
  {
    command: "foldBlock",
    description: "Collapse the current block (it stays focused)",
    keys: ["Ctrl-Shift-[", "Cmd-Alt-["],
    test: (e) => foldAtCaret(e, true),
  },
  {
    command: "unfoldBlock",
    description: "Expand the current block",
    keys: ["Cmd-Alt-]"],
    test: (e) => foldAtCaret(e, false),
  },
  {
    command: "previousSearchType",
    description:
      "Search: use the previous kind of search (a block type, or the last text)",
    keys: ["Shift-Ctrl-F3"],
    test: (e) =>
      e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key === "F3",
  },
  {
    command: "nextSearchType",
    description:
      "Search: use the next kind of search (a block type, or the last text)",
    keys: ["Ctrl-F3"],
    test: (e) =>
      e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key === "F3",
  },
  {
    command: "search",
    description:
      "Open the search settings (Enter closes them and finds the first match)",
    keys: ["F3", "Mod-F"],
    test: (e) =>
      (plain(e) && e.key === "F3") ||
      (pmod(e) && !e.shiftKey && (e.key === "f" || e.key === "F")),
  },
  {
    command: "searchNext",
    description: "Go to the next match of the search",
    keys: ["PageDown"],
    test: (e) => plain(e) && e.key === "PageDown",
  },
  {
    command: "searchPrevious",
    description: "Go to the previous match of the search",
    keys: ["PageUp"],
    test: (e) => plain(e) && e.key === "PageUp",
  },
  {
    command: "editAll",
    description:
      "Edit the whole block as text (Enter saves, Shift-Enter is a new line)",
    keys: ["Mod-Enter"],
    test: (e, mac) =>
      pmod(e) &&
      e.key === "Enter" &&
      (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey),
  },
  {
    command: "undo",
    description: "Undo",
    keys: ["Mod-Z"],
    test: (e) => pmod(e) && !e.shiftKey && (e.key === "z" || e.key === "Z"),
  },
  {
    command: "redo",
    description: "Redo",
    keys: ["Shift-Mod-Z", "Mod-Y"],
    test: (e) =>
      pmod(e) &&
      ((e.shiftKey && (e.key === "z" || e.key === "Z")) || e.key === "y"),
  },
  {
    command: "pasteBefore",
    description: "Paste before the block",
    keys: ["Shift-Mod-V"],
    test: (e) => pmod(e) && e.shiftKey && (e.key === "v" || e.key === "V"),
  },
  {
    command: "paste",
    description:
      "Paste after the block (over a hole, or over the block when it is selected)",
    keys: ["Mod-V"],
    test: (e) => pmod(e) && !e.shiftKey && (e.key === "v" || e.key === "V"),
  },
  {
    command: "copy",
    description: "Copy the selected blocks, or the block (with its comment)",
    keys: ["Mod-C"],
    test: () => false,
  },
  {
    command: "cut",
    description: "Cut the selected blocks (none selected: says so and beeps)",
    keys: ["Mod-X"],
    test: () => false,
  },
  {
    command: "insertBefore",
    description: "Insert a new block before",
    keys: ["Ctrl-["],
    test: (e) => pmod(e) && e.key === "[",
  },
  {
    command: "insertAfter",
    description: "Insert a new block after",
    keys: ["Ctrl-]"],
    test: (e) => pmod(e) && e.key === "]",
  },
  {
    command: "jumpToRoot",
    description: "Jump to the top-level block",
    keys: ["Shift-,"],
    test: (e) =>
      !mod(e) && !e.altKey && e.shiftKey && (e.key === "<" || e.key === ","),
  },
  {
    command: "readChildren",
    description: "Read the children",
    keys: ["Shift-\\"],
    test: (e) =>
      !mod(e) && !e.altKey && e.shiftKey && (e.key === "|" || e.key === "\\"),
  },
  {
    command: "toggleSelection",
    description: "Select or unselect the block",
    keys: ["Space", "Alt-Space"],
    test: (e) =>
      (plain(e) && e.key === " ") ||
      (altOnly(e) && (e.key === " " || e.code === "Space")),
  },
  {
    command: "readAncestors",
    description: "Read the ancestors",
    keys: ["\\"],
    test: (e) => plain(e) && e.key === "\\",
  },
  {
    command: "first",
    description: "First block",
    keys: ["Home"],
    test: (e) => plain(e) && e.key === "Home",
  },
  {
    command: "last",
    description: "Last visible block",
    keys: ["End"],
    test: (e) => plain(e) && e.key === "End",
  },
  {
    command: "next",
    description: "Next block",
    keys: ["Down"],
    test: (e) => plain(e) && e.key === "ArrowDown",
  },
  {
    command: "previous",
    description: "Previous block",
    keys: ["Up"],
    test: (e) => plain(e) && e.key === "ArrowUp",
  },
  {
    command: "expandOrChild",
    description: "Expand, or go to the first child",
    keys: ["Right", "Ctrl-Alt-Right"],
    test: (e) =>
      (plain(e) && e.key === "ArrowRight") ||
      (ctrlAlt(e) && e.key === "ArrowRight"),
  },
  {
    command: "collapseOrParent",
    description: "Collapse, or go to the parent",
    keys: ["Left", "Ctrl-Alt-Left"],
    test: (e) =>
      (plain(e) && e.key === "ArrowLeft") ||
      (ctrlAlt(e) && e.key === "ArrowLeft"),
  },
  {
    command: "grow",
    description: "Select the parent block (grow the selection)",
    keys: ["Alt-="],
    test: (e) => altOnly(e) && (e.code === "Equal" || e.key === "="),
  },
  {
    command: "shrink",
    description: "Go back to the selection before the last grow",
    keys: ["Alt--"],
    test: (e) => altOnly(e) && (e.code === "Minus" || e.key === "-"),
  },
  {
    command: "extendNext",
    description: "Add the next sibling to the selection",
    keys: ["Shift-Ctrl-Alt-Down", "Shift-Ctrl-Alt-PageDown"],
    test: (e) =>
      shiftCtrlAlt(e) && (e.key === "ArrowDown" || e.key === "PageDown"),
  },
  {
    command: "extendPrevious",
    description: "Add the previous sibling to the selection",
    keys: ["Shift-Ctrl-Alt-Up", "Shift-Ctrl-Alt-PageUp"],
    test: (e) => shiftCtrlAlt(e) && (e.key === "ArrowUp" || e.key === "PageUp"),
  },
  {
    command: "selectSiblings",
    description: "Select all the siblings of the block",
    keys: ["Alt-S"],
    test: (e) => altOnly(e) && (e.code === "KeyS" || e.key === "s"),
  },
  {
    command: "delete",
    description:
      "Delete the selected blocks (nothing is deleted when none is selected)",
    keys: ["Delete", "Backspace"],
    test: (e) => plain(e) && (e.key === "Delete" || e.key === "Backspace"),
  },
  {
    command: "enter",
    description: "Edit a literal; collapse or expand another block",
    keys: ["Enter"],
    test: (e) => plain(e) && e.key === "Enter",
  },
  {
    command: "typeIntoHole",
    description: "On a hole: type to fill it",
    keys: ["any character"],
    test: (e) => !mod(e) && !e.altKey && e.key.length === 1,
  },
];

/** the command a key press means, or null */
export function commandOf(e: KeyboardEvent, mac: boolean): Command | null {
  for (const k of KEYS) if (k.test(e, mac)) return k.command;
  return null;
}

/** how a key is written for this platform: `Mod` is Cmd on a Mac, Ctrl elsewhere */
export function writeKey(key: string, mac: boolean): string {
  return key.replace(/\bMod\b/g, mac ? "Cmd" : "Ctrl");
}

/**
 * Structured mode (a plain text view that knows the tree) uses block mode's command ids with the same meanings. A block key that is also a
 * text-editing key of a plain view (the arrows, Home, End, Space) cannot be used as it is, so the structured key is the nearest chord
 * CodeMirror's default keymap does not use (see spec/structured-motion.test.ts, which checks that none overlaps CodeMirror or another
 * structured key). Written in CodeMirror's syntax: `mac` and `other`. The block table accepts the structured chords of the last eight
 * commands (Ctrl-Alt-Right / Left, Alt-Space, Alt-=, Alt--, extend, Alt-S) too, so the same keys work in both modes.
 */
export type StructuredCommand =
  | "next"
  | "previous"
  | "expandOrChild"
  | "collapseOrParent"
  | "first"
  | "last"
  | "toggleSelection"
  | "grow"
  | "shrink"
  | "extendNext"
  | "extendPrevious"
  | "selectSiblings";

export interface StructuredKeySpec {
  /** the id is the block table's: the same command */
  command: StructuredCommand;
  description: string;
  mac: string;
  other: string;
}

export const STRUCTURED_KEYS: StructuredKeySpec[] = [
  {
    command: "next",
    description: "Next node in document order (as Down in block mode)",
    mac: "Ctrl-Alt-ArrowDown",
    other: "Ctrl-Alt-PageDown",
  },
  {
    command: "previous",
    description: "Previous node in document order (as Up in block mode)",
    mac: "Ctrl-Alt-ArrowUp",
    other: "Ctrl-Alt-PageUp",
  },
  {
    command: "expandOrChild",
    description: "Into the first child",
    mac: "Ctrl-Alt-ArrowRight",
    other: "Ctrl-Alt-ArrowRight",
  },
  {
    command: "collapseOrParent",
    description: "Out to the parent",
    mac: "Ctrl-Alt-ArrowLeft",
    other: "Ctrl-Alt-ArrowLeft",
  },
  {
    command: "first",
    description: "First node of the document",
    mac: "Alt-Home",
    other: "Alt-Home",
  },
  {
    command: "last",
    description: "Last visible node of the document",
    mac: "Alt-End",
    other: "Alt-End",
  },
  {
    command: "toggleSelection",
    description: "Select the node at the caret",
    mac: "Alt-Space",
    other: "Alt-Space",
  },
  {
    command: "grow",
    description: "Grow the selection to the parent",
    mac: "Alt-=",
    other: "Alt-=",
  },
  {
    command: "shrink",
    description: "Shrink the selection to the previous one",
    mac: "Alt--",
    other: "Alt--",
  },
  {
    command: "extendNext",
    description: "Extend the selection by the next sibling",
    mac: "Shift-Ctrl-Alt-ArrowDown",
    other: "Shift-Ctrl-Alt-PageDown",
  },
  {
    command: "extendPrevious",
    description: "Extend the selection by the previous sibling",
    mac: "Shift-Ctrl-Alt-ArrowUp",
    other: "Shift-Ctrl-Alt-PageUp",
  },
  {
    command: "selectSiblings",
    description: "Select all the siblings",
    mac: "Alt-s",
    other: "Alt-s",
  },
];

/**
 * Structured mode's structural edits that block mode has no key for (stage E): move the selected node(s) one place up or down among their
 * siblings (block mode moves by dragging). Delete, cut, copy and paste use the standard keys of the block table. Alt-Up / Alt-Down (moveLine)
 * and Shift-Alt-Up / Down (copyLine) are CodeMirror's, so the chord is Alt-PageUp / Alt-PageDown (free in CodeMirror's keymaps; a Mac laptop
 * types them as Fn-Option-Up / Down).
 */
export interface StructuredEditKeySpec {
  command: "moveUp" | "moveDown";
  description: string;
  mac: string;
  other: string;
}
export const STRUCTURED_EDIT_KEYS: StructuredEditKeySpec[] = [
  {
    command: "moveUp",
    description: "Move the selected node(s) before the previous sibling",
    mac: "Alt-PageUp",
    other: "Alt-PageUp",
  },
  {
    command: "moveDown",
    description: "Move the selected node(s) after the next sibling",
    mac: "Alt-PageDown",
    other: "Alt-PageDown",
  },
];
