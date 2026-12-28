/**
 * The public API of the package: what an editor page and a language package (such as `@bootstrapworld/cmb6-wescheme`) import. Everything
 * else under `src/` is internal and may change.
 */
import {
  createBlockEditor as create,
  type EditorInternals,
} from "./editor/lezer-view";
import { checkBlockEditor as check } from "./editor/check";
import type { BlockEditor, BlockEditorOptions } from "./editor/api";
export type { BlockEditor, BlockEditorOptions, NodeRef } from "./editor/api";
/** a block editor in `parent`, an element or a shadow root (or, CodeMirror's way, from one configuration object) */
export const createBlockEditor: {
  (
    parent: HTMLElement | ShadowRoot,
    text: string,
    options: BlockEditorOptions
  ): BlockEditor;
  (config: BlockEditorOptions): BlockEditor;
} = create;
/** for a language's tests: what is wrong with the drawn blocks of an editor (empty when nothing is) */
export const checkBlockEditor = (ed: BlockEditor): string[] =>
  check(ed as EditorInternals);
export type { ErrorReport } from "./feedback/error-report";
export type { SoundName, SoundEvent, SoundPlayer } from "./feedback/sound";
export { mountModeToggle, type ModeToggle } from "./ui/mode";
export type { Mode } from "./editor/mode-state";
import {
  lezerLanguage as makeLanguage,
  type BlockTable as Table,
} from "./language/lezer";
import type { LezerLanguage } from "./editor/api";
import type { Parser } from "@lezer/common";
export type { LezerLanguage, LezerLanguage as Language } from "./editor/api";
export const lezerLanguage: (parser: Parser, table: Table) => LezerLanguage =
  makeLanguage;
export {
  localesOf,
  localized,
  withLocales,
  DEFAULT_BLANK,
  type BlockRow,
  type BlockTable,
  type Locale,
  type Syntax,
} from "./language/lezer";
export { lineSeparator } from "./language/writing";
export {
  afterElse,
  afterSign,
  afterSpace,
  afterWord,
  between,
} from "./language/first-block";
export { arraySizes, bareParameter } from "./language/last-block";
export {
  binaryRow,
  leaf,
  list,
  one,
  rows,
  rowWords,
  unaryRow,
} from "./language/rows";
export { readerParser, type ReadNode } from "./language/reader-parser";
export { tagChanges } from "./language/tag-changes";
export {
  bracedEmptyChange,
  type BracedRules,
} from "./language/braced-empty-change";
export { edited, type Edited, type Sign } from "./language/edited";
export {
  punctuationChanges,
  type PunctuationRules,
} from "./language/punctuation-changes";
export {
  englishMessages,
  type EditorLocale,
  type Messages,
} from "./feedback/messages";
export type {
  ReadonlyNode as BNode,
  ReadonlySlot as Slot,
  TextChange,
  TextSource,
} from "./model/types";
export { explainError, refusal } from "./language/explain";
// (a language is a package of its own, such as `@bootstrapworld/cmb6-javascript`; the looks that several of them share are here)
export { explainBrackets } from "./language/explain";
import statementsCssText from "./draw/css/statements.css";
import snapCssText from "./draw/css/snap.css";
/** the look of the statement languages (JavaScript, Python, Pyret), as CSS text */
export const statementsCss: string = statementsCssText;

const HAS_CLOSURE =
  ".blocks-call:where(:has(> .blocks-args > .blocks-closure))";
const SNAP_PLACES: Record<string, string> = {
  stack: `:where(.cm-line, .blocks-drag-preview, .blocks-args[data-slot="body"], .blocks-decorated > .blocks-slot[data-slot="definition"], .blocks-decorated > .blocks-args[data-slot="decorators"], ${HAS_CLOSURE} > .blocks-args[data-slot="args"])`,
  box: `:where(.blocks-args[data-slot="body"], .blocks-args[data-slot="decorators"], .blocks-decorated > .blocks-slot[data-slot="definition"], ${HAS_CLOSURE} > .blocks-args[data-slot="args"])`,
  c: `:where(.blocks-if, .blocks-for, .blocks-while, .blocks-with, .blocks-try, .blocks-match, .blocks-do, .blocks-repeat, .blocks-function, .blocks-class, .blocks-closure, ${HAS_CLOSURE})`,
  hat: `:where(.blocks-function, .blocks-class, .blocks-closure, ${HAS_CLOSURE})`,
  band: `:where(.blocks-branch, .blocks-elseif, .blocks-args[data-slot="else"] > .blocks-block)`,
  body: `:where(.blocks-slot[data-slot="body"], .blocks-slot[data-slot="then"], .blocks-args[data-slot="body"], .blocks-args[data-slot="rest"], .blocks-args[data-slot="elifs"], .blocks-args[data-slot="else"], .blocks-args[data-slot="args"])`,
};
/**
 * The stack look (coloured bricks that interlock: Python, Lua) as the sheet of the language `lang`: every rule is under
 * `.blocks-lang-<lang>`, and the places the sheet names (`.snap-c` ...) are spelled out. Put it after `statementsCss` in the table's `css`.
 */
export function snapCss(lang: string): string {
  // (String(): Playwright's loader turns a .css import into a stub object, and e2e only needs it not to throw)
  return String(snapCssText)
    .replace(/\.blocks-lang-SNAP/g, `.blocks-lang-${lang}`)
    .replace(/\.snap-(\w+)/g, (m, k: string) => SNAP_PLACES[k] ?? m);
}

export { spanishEditor, spanishMessages } from "./feedback/locales/es";
export { spanishTableWords } from "./feedback/locales/words-es";
