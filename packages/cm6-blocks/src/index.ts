/**
 * The public API of the package: what an editor page and a language package (such as `@bootstrapworld/cmb6-wescheme`) import. Everything
 * else under `src/` is internal and may change.
 */
import {
  createBlockEditor as create,
  checkBlockEditor as check,
  type EditorInternals,
} from "./lezer-view";
import type { BlockEditor, BlockEditorOptions } from "./api";
export type { BlockEditor, BlockEditorOptions, NodeRef } from "./api";
/** a block editor in `parent` (or, CodeMirror's way, from one configuration object) */
export const createBlockEditor: {
  (parent: HTMLElement, text: string, options: BlockEditorOptions): BlockEditor;
  (config: BlockEditorOptions): BlockEditor;
} = create;
/** for a language's tests: what is wrong with the drawn blocks of an editor (empty when nothing is) */
export const checkBlockEditor = (ed: BlockEditor): string[] =>
  check(ed as EditorInternals);
export type { ErrorReport } from "./error-report";
export type { SoundName, SoundEvent, SoundPlayer } from "./sound";
export { mountModeToggle, type ModeToggle } from "./mode";
export type { Mode } from "./mode-state";
import {
  lezerLanguage as makeLanguage,
  type BlockTable as Table,
} from "./lezer";
import type { LezerLanguage } from "./api";
import type { Parser } from "@lezer/common";
export type { LezerLanguage, LezerLanguage as Language } from "./api";
export const lezerLanguage: (parser: Parser, table: Table) => LezerLanguage =
  makeLanguage;
export {
  lineSeparator,
  localesOf,
  localized,
  withLocales,
  type BlockRow,
  type BlockTable,
  type Locale,
  type Syntax,
} from "./lezer";
export { englishMessages, type EditorLocale, type Messages } from "./messages";
export type {
  ReadonlyNode as BNode,
  ReadonlySlot as Slot,
  TextChange,
  TextSource,
} from "./types";
export { explainError, refusal } from "./explain";
// (a language is a package of its own, such as `@bootstrapworld/cmb6-javascript`; the looks that several of them share are here)
export { explainBrackets } from "./explain";
import schemeCssText from "./css/scheme.css";
import statementsCssText from "./css/statements.css";
/** the look of the Schemes, and the look of the statement languages (JavaScript, Python, Pyret), as CSS text */
export const schemeCss: string = schemeCssText;
export const statementsCss: string = statementsCssText;

export { spanishEditor, spanishMessages } from "./locales/es";
export { spanishTableWords } from "./locales/words-es";
