import type { InternalOptions } from "../src/editor/lezer-view";
import type { Locale } from "../src/language/lezer";
import type { SoakLanguage } from "./soak-language";

/** what a language package tells the demo page and the fuzzers about itself (its spec/language.ts) */
export interface LanguageEntry {
  id: string;
  /** as the demo's language picker shows it */
  name: string;
  parser: unknown;
  table: NonNullable<InternalOptions["table"]>;
  /** the table's spoken languages other than English, by code */
  spoken: Record<string, Locale>;
  /**
   * how the soak runner picks this language for a seed that asks for none: with this `chance`, by a draw of its own (`seed * times + plus`),
   * the languages tried in `order`, so that adding one leaves the other seeds as they were. With `from`, only instead of that language.
   * (Scheme, JavaScript and Python have no draw: they share what is left.)
   */
  draw?: {
    order: number;
    times: number;
    plus: number;
    chance: number;
    from?: string;
  };
  soak: SoakLanguage;
  /** the demo's program, and its larger one with every construct */
  sample: string;
  constructs: string;
  /** for the random steps of spec/steps.ts */
  steps: {
    start: string[];
    snippets: string[];
    words: string[];
    /** what is written into a list inside a block, where `snippets[0]` is no list item (SQL: it is a statement) */
    item?: string;
  };
  /** for scripts/parse-fuzz.ts */
  fuzz: {
    comments: { line: string; open: string; close: string };
    openers: string[];
    tokens: string[];
  };
}
