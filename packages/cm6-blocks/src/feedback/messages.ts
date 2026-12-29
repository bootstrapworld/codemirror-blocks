/**
 * What the editor says that is not part of a language's rows: the announcements for a screen reader ("changed x", "Moved up", "UNDID: ..."), the
 * counts of the program summary, and the sentences that refuse something. They are English by default; a language's table can give `messages`
 * (a `Partial<Messages>`) to say them another way, so that a language and the words of its editor are chosen together.
 *
 * There are two kinds: functions, for what has words of the program in it (word order, plurals and joiners are the translation's business), and
 * `phrases`, a dictionary from a fixed English sentence to its translation, for what the editor says whole ("Nothing selected"): a sentence that
 * is not in it is said as it is, so a translation can be done a few sentences at a time.
 */
export interface Messages {
  /**
   * fixed sentences, English -> the language's: anything not listed is said in English. The English sentence is the key, so rewording one
   * in the editor breaks its translations: that is a breaking change
   */
  phrases: Record<string, string>;
  /** "a and b": two things said together (more than two are joined with commas first) */
  and: string;
  /** "editing x.  Use Enter to save, and Alt-Q to cancel" */
  editing(what: string): string;
  /** the comment box: `at` says which comment of the block it is, when there are several ("editing comment 1 of 2: words. ...") */
  editingComment(words: string, at?: { n: number; count: number }): string;
  /** the label of a block that the page locked: "x, locked" */
  locked(what: string): string;
  /** the label of a block that has a comment: "x, with comment: words" */
  withComment(what: string, words: string): string;
  /** the label of a block that has several: "x, with 2 comments: words; more words" */
  withComments(what: string, words: readonly string[]): string;
  noComments: string;
  /** "inserted x" / "changed x" / "deleted x": the words of one edit (a few of them are said together, joined with `and`) */
  inserted(what: string): string;
  changed(what: string): string;
  deleted(what: string): string;
  cut(what: string): string;
  copied(what: string): string;
  collapsed(what: string): string;
  /** a paste that was refused: over the node, or before / after it */
  cannotPaste(over: boolean, before: boolean): string;
  /** "UNDID: x" / "UNDID" (nothing to say of what was undone) */
  undid(what?: string): string;
  redid(what?: string): string;
  /** "3 of 5" */
  position(n: number, count: number): string;
  searchingBy(type: string, position: string): string;
  searchingFor(text: string, position: string): string;
  /** a node and how deeply it is nested: "call, at level 2" */
  atLevel(what: string, level: number): string;
  /** the ancestors, from the node outwards: "call, inside define" */
  inside: string;
  noChildren: string;
  /** the program summary: "At the top level, this program contains ${contents}." */
  summary(contents: string): string;
  nothing: string;
  /** "3 calls": a count of one kind of block (`one` when n is 1, else `many`: the label, and its plural if the row gives one) */
  count(n: number, label: string, plural?: string): string;
  /** "a, b, and c": the list of kinds in the summary */
  list(parts: readonly string[]): string;
}

const plural = (label: string): string =>
  /(s|x|sh|ch)$/.test(label) ? label + "es" : label + "s";

export const englishMessages: Messages = {
  phrases: {},
  and: " and ",
  editing: (what) => `editing ${what}.  Use Enter to save, and Alt-Q to cancel`,
  noComments: "this language has no comments",
  editingComment: (words, at) =>
    at
      ? `editing comment ${at.n} of ${at.count}: ${words}.  Use Enter to save, Alt-Q to cancel, and Shift-Ctrl-] to go to the next comment`
      : `editing comment: ${words}.  Use Enter to save, and Alt-Q to cancel`,
  locked: (what) => `${what}, locked`,
  withComment: (what, words) => `${what}, with comment: ${words}`,
  withComments: (what, words) =>
    `${what}, with ${words.length} comments: ${words.join("; ")}`,
  inserted: (what) => `inserted ${what}`,
  changed: (what) => `changed ${what}`,
  deleted: (what) => `deleted ${what}`,
  cut: (what) => `cut ${what}`,
  copied: (what) => `copied ${what}`,
  collapsed: (what) => `collapsed ${what}`,
  cannotPaste: (over, before) =>
    over
      ? "Cannot paste over this node."
      : `Cannot paste ${before ? "before" : "after"} this node.`,
  undid: (what) => (what ? `UNDID: ${what}` : "UNDID"),
  redid: (what) => (what ? `REDID: ${what}` : "REDID"),
  position: (n, count) => `${n} of ${count}`,
  searchingBy: (type, position) => `Searching by ${type}, ${position}`,
  searchingFor: (text, position) => `Searching for text '${text}', ${position}`,
  atLevel: (what, level) => `${what}, at level ${level}`,
  inside: ", inside ",
  noChildren: "no children",
  summary: (contents) => `At the top level, this program contains ${contents}.`,
  nothing: "nothing",
  count: (n, label, pluralLabel) =>
    `${n} ${n === 1 ? label : (pluralLabel ?? plural(label))}`,
  list: (parts) =>
    parts.length > 2
      ? parts.slice(0, -1).join(", ") + ", and " + parts[parts.length - 1]
      : parts.join(" and "),
};

/**
 * The editor's words in one spoken language, whatever programming language it is used with: a pack of its own (an optional package, not part
 * of the editor), given to the editor as `editorLocales: { es: pack }`. A programming language's own `Locale` (blocks, descriptions, error
 * wording) is the table's. Both are chosen by the same code (`ed.setLocale`).
 */
export interface EditorLocale {
  /** the language's name in itself ("Español"), for a menu */
  name: string;
  messages: Partial<Messages>;
}

/** messages put over each other, later ones first to win; the fixed sentences (`phrases`) are put together, not replaced */
export const mergeMessages = (
  ...parts: (Partial<Messages> | undefined)[]
): Partial<Messages> => {
  const out: Partial<Messages> = {};
  for (const p of parts) {
    if (!p) continue;
    Object.assign(out, p, {
      phrases: { ...out.phrases, ...p.phrases },
    });
  }
  if (!Object.keys(out.phrases ?? {}).length) delete out.phrases;
  return out;
};

/** the messages of a table: its own over the English ones */
export const messagesOf = (own?: Partial<Messages>): Messages =>
  own ? { ...englishMessages, ...own } : englishMessages;

/** what a dialog or a button of the editor needs to be written: the words, and the language they are in */
export interface UiWords {
  t(text: string): string;
  /** for the element's `lang`; undefined: the editor has one language only, and the page's own stands */
  lang?: string;
}
export const uiWords = (ed: {
  msg?: Messages;
  locale(): string;
  locales(): unknown[];
}): UiWords => ({
  t: (text) => (ed.msg ? phrase(ed.msg, text) : text),
  lang: ed.locales().length > 1 ? ed.locale() : undefined,
});

/** a fixed sentence in the language's words (as it is when the language has none for it) */
export const phrase = (m: Messages, text: string): string =>
  m.phrases[text] ?? text;
