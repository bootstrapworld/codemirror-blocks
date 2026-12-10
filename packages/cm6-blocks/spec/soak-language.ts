import type { Rnd } from "./soak-random";

/** what a language package gives the soak runner (its `spec/soak.ts`) */
export interface SoakLanguage {
  /** small pieces of source */
  snippets: string[];
  /** words for text edits: some make a program that does not parse */
  words: string[];
  /** text that does not parse */
  broken: string[];
  /** hand-written programs to start from */
  start: string[];
  /** a long document from many programs, for a language whose document is one value (JSON); undefined: one after the other */
  wrap?(forms: string[]): string;
  /** what starts a line comment (a language with block comments only: what opens one; "": there are no comments) */
  comment: string;
  /** and what ends it, for a language with block comments only */
  commentEnd?: string;
  /** what structured mode's typing step types or pastes */
  typed: string[];
  /** a random valid program */
  program(rnd: Rnd): string;
}
