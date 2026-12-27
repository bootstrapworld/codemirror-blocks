// Every language the demo page and the fuzzers know. A new language is one import and one name here; the rest is in its own package
// (spec/language.ts). The order is that of the demo's language picker.
import { scheme } from "../../cmb6-scheme/spec/language";
import { javascript } from "../../cmb6-javascript/spec/language";
import { python } from "../../cmb6-python/spec/language";
import { wescheme } from "../../cmb6-wescheme/spec/language";
import { pyret } from "../../cmb6-pyret/spec/language";
import { html } from "../../cmb6-html/spec/language";
import { css } from "../../cmb6-css/spec/language";
import { rust } from "../../cmb6-rust/spec/language";
import { json } from "../../cmb6-json/spec/language";
import { sql } from "../../cmb6-sql/spec/language";
import { xml } from "../../cmb6-xml/spec/language";
import { java } from "../../cmb6-java/spec/language";
import { go } from "../../cmb6-go/spec/language";
import { cpp } from "../../cmb6-cpp/spec/language";
import { csharp } from "../../cmb6-csharp/spec/language";
import { sass } from "../../cmb6-sass/spec/language";
import { lua } from "../../cmb6-lua/spec/language";
import { php } from "../../cmb6-php/spec/language";
import { wast } from "../../cmb6-wast/spec/language";
import { yaml } from "../../cmb6-yaml/spec/language";
import type { LanguageEntry } from "./language-entry";

export const LANGUAGES: LanguageEntry[] = [
  scheme,
  javascript,
  python,
  wescheme,
  pyret,
  html,
  css,
  rust,
  json,
  sql,
  xml,
  java,
  go,
  cpp,
  csharp,
  lua,
  sass,
  php,
  wast,
  yaml,
];
/** one record per language, keyed by its id */
export const perLanguage = <T>(
  of: (l: LanguageEntry) => T
): Record<string, T> => Object.fromEntries(LANGUAGES.map((l) => [l.id, of(l)]));
