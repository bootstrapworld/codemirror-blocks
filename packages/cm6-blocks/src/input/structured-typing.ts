/*
 * Structured mode, stage D (doc/experiments/cm6-plain-mode.md): well-formedness while typing. Structured mode ONLY.
 * Policy (provisional, the user has not decided): unparseable text is allowed while an edit is in progress (typed characters are never
 * refused), but a COMPLETE gesture (a paste, a cut, a drop, a deletion of a selection) never leaves more errors than it found when the
 * editor can prevent it: the gesture is repaired (a closer added after pasted text, an unbalanced closer dropped, the partner of a deleted
 * opener deleted too) or refused with the beep and an announcement. What remains is marked by stage B's error marks.
 * Why not @codemirror/autocomplete's closeBrackets: it is not a dependency of this package, it keeps its own state of "brackets I inserted"
 * (so a closer typed by hand never steps over), and knows nothing of the tree; ours asks the Lezer tree whether the caret is in a string or a
 * comment, and uses only point queries (no scan of the tree per keystroke).
 */
import { keepLanguageSkips, trialState } from "../editor/language-skips";
import {
  Annotation,
  EditorSelection,
  EditorState,
  Prec,
  type ChangeSpec,
  type Extension,
  type Text,
  Transaction,
  type TransactionSpec,
} from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import type { BlockTable, Syntax } from "../language/lezer";
import { blockSigns } from "../language/writing";

/** the parts of a language's table that typing and pasting read */
export type Written = Pick<
  BlockTable,
  "lineComment" | "otherLineComment" | "syntax" | "noComments"
>;

export type Lexical = "code" | "string" | "comment";

export interface TypingHost {
  ready(): boolean;
  /** how the language writes comments, strings and brackets */
  table(): Written;
  /** is `pos` in code, in a string or in a comment (by the Lezer tree: a point query) */
  lexical(state: EditorState, pos: number): Lexical;
  /** how many parse errors the state has (O(1): the editor keeps the list) */
  errorCount(state: EditorState): number;
  /** a refused gesture: beep and say why */
  refuse(message: string): void;
}

const CLOSER: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
};
const CLOSERS = ")]}";
const WORD = /[\p{L}\p{N}_$]/u;
const isWord = (c: string): boolean => c !== "" && WORD.test(c);

const pairsOf = ({ pairs }: Syntax = {}) => ({
  brackets: pairs?.brackets ?? "([{",
  quotes: pairs?.quotes ?? "",
});

/* ---------------------------------------------------------------- typed characters */

interface Typed {
  changes: ChangeSpec;
  anchor: number;
  head: number;
}

/** the caret, and what is around it: the characters beside it, and whether it is in code, a string or a comment */
interface Caret {
  at: number;
  prev: string;
  next: string;
  where: ReturnType<TypingHost["lexical"]>;
  doc: Text;
  syntax: Syntax;
}

/** `c` typed over the selection [from, to]: it is put around it (the content stays selected) */
const wrap = (from: number, to: number, c: string): Typed => ({
  changes: [
    { from, insert: c },
    { from: to, insert: CLOSER[c] ?? c },
  ],
  anchor: from + 1,
  head: to + 1,
});
/** the character that is there is the one typed: the caret goes over it */
const stepOver = ({ at }: Caret): Typed => ({ changes: [], ...cursor(at + 1) });
/** `text` typed at the caret, which is after its first character then */
const insertAround = ({ at }: Caret, text: string): Typed => ({
  changes: { from: at, insert: text },
  ...cursor(at + 1),
});
/** what comes after the `\` of a character literal (`#\(`) is no delimiter */
const inCharLiteral = ({ syntax, prev }: Caret): boolean =>
  !!syntax.charLiterals && prev === "\\";

function typedQuote(caret: Caret, c: string): Typed | null {
  const { at, prev, next, where, doc, syntax } = caret;
  if (where === "string" && next === c) return stepOver(caret);
  if (where !== "code" || inCharLiteral(caret)) return null;
  // a triple quote: `""` and a third quote makes `""""""` with the caret in the middle
  const isThird =
    prev === c && doc.sliceString(Math.max(0, at - 3), at - 2) !== c;
  if (syntax.tripleQuotes && isThird && next !== c)
    return insertAround(caret, c.repeat(4));
  if (isWord(prev) && !syntax.stringPrefix?.test(prev)) return null;
  if (isWord(next) || next === c) return null;
  return insertAround(caret, c + c);
}

/** what typing `c` does at the range [from, to] of `state`: null for "the ordinary insertion" */
export function typedAt(
  h: TypingHost,
  state: EditorState,
  from: number,
  to: number,
  c: string
): Typed | null {
  if (c.length !== 1) return null;
  const syntax = h.table().syntax ?? {};
  const { brackets, quotes } = pairsOf(syntax);
  const isQuote = quotes.includes(c);
  const isOpen = brackets.includes(c);
  const isClose = CLOSERS.includes(c) && brackets.includes(opener(c));
  if (!isQuote && !isOpen && !isClose) return null;
  const { doc } = state;
  const where = h.lexical(state, from);
  if (from !== to) {
    // (a quote inside a string or comment is plain text)
    if (isClose || (isQuote && where !== "code")) return null;
    return wrap(from, to, c);
  }
  const prev = from > 0 ? doc.sliceString(from - 1, from) : "";
  const next = to < doc.length ? doc.sliceString(to, to + 1) : "";
  const caret: Caret = { at: from, prev, next, where, doc, syntax };
  // (code only: in a string or comment a bracket is text)
  if (isClose) return next === c && where === "code" ? stepOver(caret) : null;
  if (isQuote) return typedQuote(caret, c);
  return where !== "code" || isWord(next) || inCharLiteral(caret)
    ? null
    : insertAround(caret, c + CLOSER[c]);
}
const cursor = (at: number) => ({ anchor: at, head: at });
const opener = (close: string): string => "([{"[CLOSERS.indexOf(close)];

/** the transaction that typing `c` makes over the whole selection, or null when no range wants anything special */
export function typeChar(
  h: TypingHost,
  state: EditorState,
  from: number,
  to: number,
  c: string
): TransactionSpec | null {
  const main = state.selection.main;
  // (the input handler's range is the main one; with several cursors every range is treated alike)
  if (main.from !== from || main.to !== to) {
    const t = typedAt(h, state, from, to, c);
    if (!t) return null;
    return {
      changes: t.changes,
      selection: EditorSelection.single(t.anchor, t.head),
      userEvent: "input.type",
      scrollIntoView: true,
    };
  }
  let any = false;
  const spec = state.changeByRange((r) => {
    const t = typedAt(h, state, r.from, r.to, c);
    if (!t) {
      const ch = { from: r.from, to: r.to, insert: c };
      return {
        changes: ch,
        range: EditorSelection.cursor(r.from + c.length),
      };
    }
    any = true;
    return {
      changes: t.changes,
      range: EditorSelection.range(t.anchor, t.head),
    };
  });
  if (!any) return null;
  return { ...spec, userEvent: "input.type", scrollIntoView: true };
}

/* ---------------------------------------------------------------- backspace / delete of an empty pair */

/** the changes that delete the empty pair around or after the caret (`forward`: the caret is before the opener), or null */
export function emptyPair(
  h: TypingHost,
  state: EditorState,
  pos: number,
  forward: boolean
): { from: number; to: number } | null {
  const doc = state.doc;
  const at = forward ? pos : pos - 1;
  if (at < 0 || at + 2 > doc.length) return null;
  const a = doc.sliceString(at, at + 1);
  const b = doc.sliceString(at + 1, at + 2);
  const table = h.table();
  const { brackets, quotes } = pairsOf(table.syntax);
  if (brackets.includes(a) && CLOSER[a] === b) {
    return h.lexical(state, at) === "code" ? { from: at, to: at + 2 } : null;
  }
  if (quotes.includes(a) && a === b) {
    // `""` is empty when the second one closes the string the first one opened, and no third quote makes it a triple
    const before = at > 0 ? doc.sliceString(at - 1, at) : "";
    const after = at + 2 < doc.length ? doc.sliceString(at + 2, at + 3) : "";
    if (before === a || after === a || isWord(before)) return null;
    return h.lexical(state, at + 1) === "string"
      ? { from: at, to: at + 2 }
      : null;
  }
  return null;
}

/* ---------------------------------------------------------------- balance of a piece of text */

/** the delimiters of `text` that no other delimiter of it matches: the closers with nothing to close (their indexes), and the openers left open (the closers they need, innermost last) */
export function balanceOf(
  text: string,
  table: Written
): { free: number[]; open: string[] } {
  const { syntax = {} } = table;
  // (a language with block comments only, CSS or HTML, names no line comment: `//` is then ordinary text)
  const lineComment =
    table.lineComment ?? (syntax.blockComment || table.noComments ? "" : "//");
  const startsLine = (at: number): boolean =>
    (!!lineComment && text.startsWith(lineComment, at)) ||
    text.slice(at, at + 2).search(table.otherLineComment ?? /$^/) === 0;
  const { brackets } = pairsOf(syntax);
  const {
    strings = "\"'`",
    multiline = "`",
    tripleQuotes,
    charLiterals,
  } = syntax;
  const free: number[] = [];
  const stack: string[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i];
    const signs = blockSigns(syntax, text, i);
    if (signs) {
      const e = text.indexOf(signs[1], i + signs[0].length);
      i = e < 0 ? n : e + signs[1].length;
    } else if (startsLine(i)) {
      const e = text.indexOf("\n", i);
      i = e < 0 ? n : e + 1;
    } else if (charLiterals && text.startsWith("#\\", i)) {
      i += 3;
    } else if (strings.includes(c)) {
      const triple = !!tripleQuotes && text.startsWith(c.repeat(3), i);
      const end = triple ? c.repeat(3) : c;
      i += end.length;
      for (; i < n; i++) {
        if (text[i] === "\\") i++;
        else if (text.startsWith(end, i)) break;
        else if (!triple && !multiline.includes(c) && text[i] === "\n") break;
      }
      i += end.length;
    } else {
      if (brackets.includes(c)) stack.push(CLOSER[c]);
      else if (CLOSERS.includes(c) && brackets.includes(opener(c))) {
        if (stack.length && stack[stack.length - 1] === c) stack.pop();
        else free.push(i);
      }
      i++;
    }
  }
  return { free, open: stack.reverse() };
}

/* ---------------------------------------------------------------- the filter */

/** on a paste of what was just cut: the parse errors of the program it was cut from, which it may bring back */
export const pasteBack = Annotation.define<number>();

const EVENTS = /^(input\.(paste|drop)|delete|move)/;
const eventOf = (tr: Transaction): string => {
  const e = tr.annotation(Transaction.userEvent);
  return typeof e === "string" ? e : "";
};
/** a complete gesture: a paste, a drop, a cut, a deletion of a selection (or of more than one character), a move; typed characters and single-character deletes are mid-edit */
const gestureOf = (tr: Transaction): boolean => {
  const e = eventOf(tr);
  if (!EVENTS.test(e)) return false;
  if (
    (e.startsWith("delete.backward") || e.startsWith("delete.forward")) &&
    tr.startState.selection.ranges.every((r) => r.empty)
  ) {
    let gone = 0;
    tr.changes.iterChangedRanges((a, b) => (gone += b - a));
    if (gone <= 2) return false;
  }
  return true;
};

/** a repaired or refused gesture: `tr` itself, a replacement spec, or [] (refused) */
function repair(
  h: TypingHost,
  tr: Transaction,
  before: number
): readonly TransactionSpec[] | Transaction {
  const start = tr.startState;
  const ch: { from: number; to: number; insert: string }[] = [];
  tr.changes.iterChanges((from, to, _a, _b, ins) =>
    ch.push({ from, to, insert: ins.toString() })
  );
  const event = tr.annotation(Transaction.userEvent) as string | undefined;
  const table = h.table();
  const tries: ChangeSpec[] = [];
  let caret: ((changes: ChangeSpec) => number) | null = null;
  if (ch.length === 1) {
    const { from, to, insert } = ch[0];
    if (insert !== "") {
      const b = balanceOf(insert, table);
      const drop = (t: string): string => {
        let o = "";
        let k = 0;
        for (const i of b.free) {
          o += t.slice(k, i);
          k = i + 1;
        }
        return o + t.slice(k);
      };
      const fixed = drop(insert) + b.open.join("");
      tries.push({ from, to, insert: fixed });
      if (b.free.length && b.open.length)
        tries.push({ from, to, insert: drop(insert) });
      if (b.free.length && b.open.length)
        tries.push({ from, to, insert: insert + b.open.join("") });
      caret = (c) => from + (c as { insert: string }).insert.length;
    } else if (from < to) {
      // a deletion: what it takes from a pair leaves the partner; take the partners of openers too (closers it takes are refused)
      const b = balanceOf(start.doc.sliceString(from, to), table);
      if (!b.free.length && b.open.length) {
        const rest = start.doc.sliceString(to);
        const r = balanceOf(rest, table);
        const need = b.open;
        const got: number[] = [];
        for (const i of r.free) {
          if (got.length < need.length && rest[i] === need[got.length])
            got.push(i);
        }
        if (got.length === need.length)
          tries.push([
            { from, to },
            ...got.map((i) => ({ from: to + i, to: to + i + 1 })),
          ]);
      }
      caret = () => from;
    }
  }
  for (const changes of tries) {
    const spec: TransactionSpec = {
      changes,
      userEvent: event,
      scrollIntoView: true,
      effects: tr.effects,
      filter: false,
    };
    const made = trialState(start, spec);
    if (h.errorCount(made) <= before) {
      const at = caret
        ? caret(Array.isArray(changes) ? changes[0] : changes)
        : 0;
      return [
        {
          ...spec,
          selection: EditorSelection.cursor(Math.min(at, made.doc.length)),
          filter: false,
        },
      ];
    }
  }
  h.refuse(
    ch.some((c) => c.insert !== "")
      ? "That would leave unbalanced brackets"
      : "That would leave a bracket without its partner"
  );
  return [];
}

/** the extension: typed pairs, step-over, empty-pair delete, and the gesture filter */
export function structuredTyping(h: TypingHost): Extension {
  return [
    EditorView.inputHandler.of((view, from, to, text) => {
      if (!h.ready() || view.composing || view.compositionStarted) return false;
      const spec = typeChar(h, view.state, from, to, text);
      if (!spec) return false;
      view.dispatch(spec);
      return true;
    }),
    Prec.high(
      keymap.of(
        (["Backspace", "Delete"] as const).map((key) => ({
          key,
          run: (view: EditorView): boolean => {
            const sel = view.state.selection;
            if (!h.ready() || sel.ranges.some((r) => !r.empty)) return false;
            const found = sel.ranges.map((r) =>
              emptyPair(h, view.state, r.head, key === "Delete")
            );
            if (found.some((f) => !f)) return false;
            view.dispatch({
              changes: found as { from: number; to: number }[],
              userEvent:
                key === "Delete" ? "delete.forward" : "delete.backward",
              scrollIntoView: true,
            });
            return true;
          },
        }))
      )
    ),
    EditorState.transactionFilter.of((tr) => {
      if (!tr.docChanged || !h.ready() || !gestureOf(tr)) return tr;
      const before = h.errorCount(tr.startState);
      const allowed = Math.max(before, tr.annotation(pasteBack) ?? 0);
      const forget = keepLanguageSkips(tr.startState);
      if (h.errorCount(tr.state) <= allowed) return tr;
      forget();
      return repair(h, tr, before) as Transaction;
    }),
  ];
}
