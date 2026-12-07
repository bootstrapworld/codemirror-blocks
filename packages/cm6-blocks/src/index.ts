/**
 * The public API of the package: what an editor page and a language package (such as `@bootstrapworld/cm6-wescheme`) import. Everything
 * else under `src/` is internal and may change.
 */
export {
  createLezerBlockEditor,
  checkLezerEditor,
  type LezerBlockEditor,
  type LezerOptions,
} from "./lezer-view";
export { mountModeToggle, type ModeToggle } from "./mode";
export type { Mode } from "./mode-state";
export {
  lezerLanguage,
  lineSeparator,
  localesOf,
  localized,
  withLocales,
  type BlockRow,
  type BlockTable,
  type LezerLanguage,
  type Locale,
} from "./lezer";
export {
  englishMessages,
  mergeMessages,
  messagesOf,
  type EditorLocale,
  type Messages,
} from "./messages";
export type { BNode, Slot, Language, TextChange } from "./types";
export { explainError, refusal } from "./explain";
// the languages that come with the editor, and the look of Scheme (a Scheme-like language draws itself with the same sheet)
export {
  scheme,
  schemeParser,
  schemeTable,
  explainBrackets,
} from "./lang-scheme";
export {
  javascript,
  javascriptParser,
  javascriptTable,
} from "./lang-javascript";
export { python, pythonParser, pythonTable } from "./lang-python";
export { default as schemeCss } from "./css/scheme.css";
export { default as statementsCss } from "./css/statements.css";

export { spanishEditor, spanishMessages } from "./locales/es";
export { schemeEs } from "./locales/scheme-es";
export { javascriptEs } from "./locales/javascript-es";
export { pythonEs } from "./locales/python-es";
export { spanishTableWords } from "./locales/words-es";
