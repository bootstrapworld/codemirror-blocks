/*
 * The second Scheme mode: WeScheme, as the old (CodeMirror 5) editor read it. The old editor's lexer (wescheme-js) and parser
 * (sexpParser.ts) are not used: this is a rewrite of what they accept, in one small file, as a Lezer `Parser` of our own, so that
 * everything built on a Lezer tree (the table, comments, errors, incremental state) works as for the other languages.
 *
 * What it keeps of the old reader:
 *  - the brackets `( )`, `[ ]` and `{ }` are all lists, and must match;
 *  - numbers as WeScheme reads them (integers, decimals, exponents, rationals `1/2`, `#e`/`#i`/`#x`/`#b`/`#o`/`#d` prefixes, `+inf.0`,
 *    `-inf.0`, `+nan.0`, complex `1+2i`), `|a symbol with spaces|`, strings with escapes, characters `#\a` and `#\space`, `#t`/`#f`/`#true`/
 *    `#false`, `'` `` ` `` `,` `,@`, `;` and `#| |#` (nested) and `#;` comments;
 *  - the forms that the old parser made nodes of: define (a value, a function), define-struct, define-values, lambda and λ, let, let*,
 *    letrec, local, cond, case, if, begin, and, or, when, unless, require, provide. A form of the wrong shape (the wrong number of
 *    parts, a header that is not a list of names) is a call, as in the old parser; `...` is a blank.
 *
 * What differs: a parse error is an error node (the rest of the program still shows as blocks), not an exception that stops the
 * whole program. The old editor refused `quote`, `local`, `provide`, `define-values` and `case` as blocks (see the memory note
 * "WeScheme forms without blocks"); here they are blocks.
 *
 * The tree: Program > nodes. A form's keyword is a `Keyword` node (no table row: it is drawn by the row's `keyword`); a list that is a
 * part of a form (a header, parameters, bindings, a clause) has a node type of its own, so the table picks slots by type.
 */
import { spanishWords, translateError } from "./spanish";
import {
  NodeProp,
  NodeSet,
  NodeType,
  Parser,
  Tree,
  type Input,
  type PartialParse,
  type TreeFragment,
} from "@lezer/common";
import {
  explainBrackets,
  lezerLanguage,
  type BlockRow,
  type BlockTable,
  type Locale,
} from "@bootstrapworld/cm6-blocks";
import { schemeCss } from "@bootstrapworld/cmb6-scheme/css";

// ---- the tree ----

interface N {
  type: string;
  from: number;
  to: number;
  kids: N[];
}

const NAMES = [
  "Program",
  "⚠",
  "LineComment",
  "BlockComment",
  "DatumComment",
  "Keyword",
  "Symbol",
  "Blank",
  "Number",
  "String",
  "Char",
  "Boolean",
  "Quote",
  "Quasiquote",
  "Unquote",
  "UnquoteSplicing",
  "Vector",
  "ParenList",
  "DefineValue",
  "DefineFunction",
  "DefineHeader",
  "DefineParams",
  "DefineStruct",
  "DefineValues",
  "Lambda",
  "LambdaGreek",
  "ParamList",
  "Let",
  "LetStar",
  "Letrec",
  "BindingList",
  "Binding",
  "Local",
  "DefList",
  "Cond",
  "Clause",
  "Case",
  "CaseClause",
  "DatumList",
  "If",
  "Begin",
  "And",
  "Or",
  "When",
  "Unless",
  "Require",
  "Provide",
] as const;

const TYPES = NAMES.map((name, id) =>
  NodeType.define({
    id,
    name,
    top: name === "Program",
    error: name === "⚠",
    props: [],
  })
);
const ID = new Map<string, number>(NAMES.map((n, i) => [n, i]));
const NODE_SET = new NodeSet(TYPES);
void NodeProp;

/** the node types as a post-order buffer of (type, from, to, size), the form `Tree.build` reads */
function toBuffer(nodes: N[]): number[] {
  const out: number[] = [];
  const put = (n: N): number => {
    const start = out.length;
    for (const k of n.kids) put(k);
    // (children first, then the node: its size counts its children's slots and its own four)
    out.push(ID.get(n.type) as number, n.from, n.to, 0);
    out[out.length - 1] = out.length - start;
    return out.length - start;
  };
  for (const n of nodes) put(n);
  return out;
}

// ---- the reader ----

const OPEN: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
const CLOSE = new Set([")", "]", "}"]);
const DELIM = /[\s()[\]{}",;'`]/;

const NUMBER = (() => {
  const digits = "(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?";
  const real = `(?:[+-]?(?:${digits}|\\d+/\\d+)|[+-](?:inf|nan)\\.0)`;
  return new RegExp(
    `^(?:#[eEiIxXbBoOdD])*(?:${real}(?:[+-](?:${digits}|\\d+/\\d+|inf\\.0)?i)?|[+-](?:${digits}|\\d+/\\d+|inf\\.0)?i)$`
  );
})();
const BOOLEAN = /^#(?:t|f|true|false)$/;

/** a parse error: where, and what the old lexer said (its wording, without the "source:line:column:" it put in front) */
export interface ReadError {
  from: number;
  to: number;
  message: string;
}

const STRING_ESCAPES = /^[abtnvfre"'\\\n]$/;

function read(text: string, errors: ReadError[] = []): N[] {
  let pos = 0;
  /** an error node from `from` to `to`, with the old lexer's message */
  const bad = (from: number, to: number, message: string): N => {
    errors.push({ from, to, message });
    return { type: "⚠", from, to, kids: [] };
  };
  const end = text.length;

  const skipSpace = (): void => {
    while (pos < end && /\s/.test(text[pos])) pos++;
  };

  /** a comment at `pos`, or null; a block comment may nest, and one that is not closed is an error to the end of the text */
  const comment = (): N | null => {
    const c = text[pos];
    if (c === ";") {
      const from = pos;
      while (pos < end && text[pos] !== "\n") pos++;
      return { type: "LineComment", from, to: pos, kids: [] };
    }
    if (c === "#" && text[pos + 1] === "|") {
      const from = pos;
      let depth = 0;
      while (pos < end) {
        if (text[pos] === "#" && text[pos + 1] === "|") {
          depth++;
          pos += 2;
        } else if (text[pos] === "|" && text[pos + 1] === "#") {
          depth--;
          pos += 2;
          if (depth === 0)
            return { type: "BlockComment", from, to: pos, kids: [] };
        } else pos++;
      }
      return bad(
        from,
        end,
        "read: Unexpected EOF when reading a multiline comment"
      );
    }
    return null;
  };

  /** the next datum, with the comments before it going to `into`; null at a closer or the end of the text */
  const datum = (into: N[]): N | null => {
    for (;;) {
      skipSpace();
      if (pos >= end) return null;
      const c = comment();
      if (c) {
        into.push(c);
        continue;
      }
      const ch = text[pos];
      if (CLOSE.has(ch)) return null;
      if (ch === "#" && text[pos + 1] === ";") {
        // a datum comment: `#;` and the datum after it
        const from = pos;
        pos += 2;
        const inner: N[] = [];
        const d = datum(inner);
        if (!d) {
          // (the error is the `#;` alone: the comments that were read looking for the datum are nodes of their own, after it)
          into.push(
            bad(
              from,
              from + 2,
              "read: expected a commented-out element for `#;' (found end-of-file)"
            ),
            ...inner
          );
          continue;
        }
        if (d.type === "⚠") {
          // (a datum with an error in it stays an error that is seen: a comment must not hide it from the editor, which refuses edits while the text does not parse)
          into.push(
            { type: "DatumComment", from, to: from + 2, kids: [] },
            ...inner,
            d
          );
          continue;
        }
        // (comments between `#;` and its datum are inside the comment)
        into.push({ type: "DatumComment", from, to: d.to, kids: [] });
        continue;
      }
      return one();
    }
  };

  /** the datum at `pos` (not a comment, not a closer) */
  const one = (): N => {
    const from = pos;
    const ch = text[pos];
    if (ch in OPEN || (ch === "#" && text[pos + 1] in OPEN)) {
      const vector = ch === "#";
      pos += vector ? 2 : 1;
      const open = text[pos - 1];
      const kids: N[] = [];
      for (;;) {
        const d = datum(kids);
        if (d) {
          kids.push(d);
          continue;
        }
        if (pos >= end)
          return bad(
            from,
            end,
            `read: expected a ${OPEN[open]} to close ${open}`
          );
        // a closer
        pos++;
        if (text[pos - 1] !== OPEN[open])
          // (a mismatch ends the list as an error)
          return bad(
            from,
            pos,
            `read: expected a ${OPEN[open]} to close ${open} but found a ${text[pos - 1]}`
          );
        return form(
          { type: vector ? "Vector" : "ParenList", from, to: pos, kids },
          text
        );
      }
    }
    if (ch === '"') {
      pos++;
      let problem = "";
      while (pos < end && text[pos] !== '"') {
        if (text[pos] === "\\") {
          const c = text[pos + 1] ?? "";
          if (/[xuU]/.test(c)) {
            if (!/^[0-9a-fA-F]$/.test(text[pos + 2] ?? ""))
              problem ||= `read: no hex digit following \\${c} in string`;
          } else if (!STRING_ESCAPES.test(c) && !/[0-7]/.test(c) && c)
            problem ||= `read: unknown escape sequence \\${c} in string`;
          pos += 2;
        } else pos++;
      }
      if (pos >= end) {
        pos = end;
        return bad(from, end, "read: expected a closing '\"'");
      }
      pos++;
      if (problem) return bad(from, pos, problem);
      return { type: "String", from, to: pos, kids: [] };
    }
    if (ch === "'" || ch === "`" || ch === ",") {
      const type =
        ch === "'"
          ? "Quote"
          : ch === "`"
            ? "Quasiquote"
            : text[pos + 1] === "@"
              ? "UnquoteSplicing"
              : "Unquote";
      pos += type === "UnquoteSplicing" ? 2 : 1;
      const kids: N[] = [];
      const d = datum(kids);
      if (!d) {
        const mark = text.slice(from, pos);
        const action =
          type === "Quote"
            ? " quoting "
            : type === "Quasiquote"
              ? " quasiquoting "
              : " unquoting ";
        return bad(
          from,
          pos,
          `read: expected an element for${action}${mark} (found end-of-file)`
        );
      }
      return { type, from, to: d.to, kids: [...kids, d] };
    }
    if (ch === "#" && text[pos + 1] === "\\") {
      pos += 2;
      if (pos < end) {
        pos++;
        if (/[A-Za-z0-9]/.test(text[pos - 1]))
          while (pos < end && /[A-Za-z0-9]/.test(text[pos])) pos++;
      }
      return { type: "Char", from, to: pos, kids: [] };
    }
    // a symbol, a number or a boolean: up to a delimiter (a `|...|` run may hold delimiters)
    let open = -1; // (a `|` with no `|` after it: the old lexer's pattern for a symbol does not match it, so the text is an error, not a symbol)
    while (pos < end && !DELIM.test(text[pos])) {
      if (text[pos] === "|") {
        const close = text.indexOf("|", pos + 1);
        if (close < 0) open = pos;
        pos = close < 0 ? end : close + 1;
      } else pos++;
    }
    if (open >= 0) return bad(from, pos, "read: expected a closing '|'");
    if (pos === from) pos++; // (cannot happen: every delimiter was handled; never loop)
    const word = text.slice(from, pos);
    const type = BOOLEAN.test(word)
      ? "Boolean"
      : NUMBER.test(word)
        ? "Number"
        : word === "..."
          ? "Blank"
          : "Symbol";
    return { type, from, to: pos, kids: [] };
  };

  const out: N[] = [];
  for (;;) {
    const d = datum(out);
    if (d) {
      out.push(d);
      continue;
    }
    if (pos >= end) break;
    // a closer with nothing open
    out.push(bad(pos, pos + 1, `read: unexpected \`${text[pos]}'`));
    pos++;
  }
  return out;
}

/** the parse errors of `text`, with the old lexer's messages (the table's `explain` rule gives one for the error node at a range) */
export function weschemeErrors(text: string): ReadError[] {
  const errors: ReadError[] = [];
  read(text, errors);
  return errors;
}

let lastText: string | null = null;
let lastErrors: ReadError[] = [];
/** the old lexer's sentence for the error node at `from`..`to` of `text`, else the Scheme mode's wording for the first unbalanced bracket */
export function explainWescheme(
  text: string,
  from?: number,
  to?: number
): string | undefined {
  if (text !== lastText) {
    lastText = text;
    lastErrors = weschemeErrors(text);
  }
  const hit =
    from === undefined
      ? lastErrors[0]
      : (lastErrors.find((e) => e.from === from && e.to === to) ??
        lastErrors.find((e) => e.from <= from && (to ?? from) <= e.to));
  return hit?.message ?? explainBrackets(text);
}

// ---- the forms ----

const isComment = (n: N): boolean =>
  n.type === "LineComment" ||
  n.type === "BlockComment" ||
  n.type === "DatumComment";
const items = (n: N): N[] => n.kids.filter((k) => !isComment(k));
const isList = (n: N): boolean => n.type === "ParenList";
const isSym = (n: N): boolean => n.type === "Symbol";
const symbols = (n: N): boolean => isList(n) && items(n).every(isSym);

function retype(n: N, type: string): N {
  n.type = type;
  return n;
}

/** a list that holds the head of a form: its type, and the types of its parts, as the old parser read the form (a list of the wrong shape stays a call) */
function form(n: N, text: string): N {
  if (n.type !== "ParenList") return n;
  const its = items(n);
  const head = its[0];
  if (!head || !isSym(head)) return n;
  const name = text.slice(head.from, head.to);
  const rest = its.slice(1);
  const keyword = (): void => void retype(head, "Keyword");
  switch (name) {
    case "define":
      if (rest.length === 2 && isSym(rest[0])) {
        keyword();
        return retype(n, "DefineValue");
      }
      if (
        rest.length === 2 &&
        isList(rest[0]) &&
        items(rest[0]).length > 0 &&
        symbols(rest[0])
      ) {
        keyword();
        retype(rest[0], "DefineHeader");
        return retype(n, "DefineFunction");
      }
      return n;
    case "define-struct":
      if (rest.length === 2 && isSym(rest[0]) && symbols(rest[1])) {
        keyword();
        retype(rest[1], "ParamList");
        return retype(n, "DefineStruct");
      }
      return n;
    case "define-values":
      if (rest.length === 2 && symbols(rest[0])) {
        keyword();
        retype(rest[0], "ParamList");
        return retype(n, "DefineValues");
      }
      return n;
    case "lambda":
    case "λ":
      if (rest.length === 2 && symbols(rest[0])) {
        keyword();
        retype(rest[0], "ParamList");
        return retype(n, name === "λ" ? "LambdaGreek" : "Lambda");
      }
      return n;
    case "let":
    case "let*":
    case "letrec": {
      const pairs = (b: N): boolean =>
        isList(b) &&
        items(b).every(
          (p) => isList(p) && items(p).length === 2 && isSym(items(p)[0])
        );
      if (rest.length === 2 && pairs(rest[0])) {
        keyword();
        retype(rest[0], "BindingList");
        for (const p of items(rest[0])) retype(p, "Binding");
        return retype(
          n,
          name === "let" ? "Let" : name === "let*" ? "LetStar" : "Letrec"
        );
      }
      return n;
    }
    case "local":
      if (rest.length === 2 && isList(rest[0])) {
        keyword();
        retype(rest[0], "DefList");
        return retype(n, "Local");
      }
      return n;
    case "cond":
      if (
        rest.length >= 1 &&
        rest.every((c) => isList(c) && items(c).length > 0)
      ) {
        keyword();
        for (const c of rest) retype(c, "Clause");
        return retype(n, "Cond");
      }
      return n;
    case "case":
      if (
        rest.length >= 2 &&
        rest
          .slice(1)
          .every(
            (c) =>
              isList(c) &&
              items(c).length > 0 &&
              (isList(items(c)[0]) ||
                (isSym(items(c)[0]) &&
                  text.slice(items(c)[0].from, items(c)[0].to) === "else"))
          )
      ) {
        keyword();
        for (const c of rest.slice(1)) {
          retype(c, "CaseClause");
          if (isList(items(c)[0])) retype(items(c)[0], "DatumList");
        }
        return retype(n, "Case");
      }
      return n;
    case "if":
      if (rest.length === 3) {
        keyword();
        return retype(n, "If");
      }
      return n;
    case "begin":
      if (rest.length >= 1) {
        keyword();
        return retype(n, "Begin");
      }
      return n;
    case "and":
    case "or":
      keyword();
      return retype(n, name === "and" ? "And" : "Or");
    case "when":
    case "unless":
      if (rest.length >= 2) {
        keyword();
        return retype(n, name === "when" ? "When" : "Unless");
      }
      return n;
    case "require":
      if (rest.length >= 1) {
        keyword();
        return retype(n, "Require");
      }
      return n;
    case "provide":
      if (rest.length >= 1) {
        keyword();
        return retype(n, "Provide");
      }
      return n;
    default:
      return n;
  }
}

// ---- the Lezer parser ----

class WeSchemeParse implements PartialParse {
  parsedPos = 0;
  stoppedAt: number | null = null;
  constructor(private input: Input) {}
  advance(): Tree {
    const length = this.input.length;
    const text = this.input.read(0, length);
    const nodes = read(text);
    this.parsedPos = length;
    return Tree.build({
      buffer: toBuffer(nodes),
      nodeSet: NODE_SET,
      topID: 0,
      length,
    });
  }
  stopAt(pos: number): void {
    this.stoppedAt = pos;
  }
}

/** a Lezer parser of our own: every parse reads the whole text (the fragments of an earlier tree are not used), which is what the adapter's `freshParseBelow` does for a small document anyway */
class WeSchemeParser extends Parser {
  createParse(
    input: Input,
    _fragments: readonly TreeFragment[],
    _ranges: readonly { from: number; to: number }[]
  ): PartialParse {
    return new WeSchemeParse(input);
  }
}

export const weschemeParser = new WeSchemeParser();

// ---- the table ----

const atom = (dataType: string): BlockRow => ({
  kind: "literal",
  label: dataType,
  leaf: true,
  dataType,
});

/** a form `(keyword slot slot ...)`: the slots by position (the keyword is not numbered) */
const keyed = (
  kind: string,
  label: string,
  keyword: string,
  describe: string,
  slots: NonNullable<BlockRow["slots"]>
): BlockRow => ({ kind, label, describe, keyword, brackets: true, slots });

const one = (name: string, at: number) => ({
  name,
  kind: "one" as const,
  take: [`#${at}`],
});
const rest = (name: string, from?: string[]) => ({
  name,
  kind: "list" as const,
  take: from ?? ("*" as const),
});

const comment: BlockRow = {
  kind: "comment",
  label: "comment",
  leaf: true,
  topLevelOnly: true,
};

export const weschemeTable: BlockTable = {
  lang: "scheme",
  syntax: {
    pairs: { quotes: '"' },
    blockComment: ["#|", "|#"],
    strings: '"',
    multiline: '"',
    charLiterals: true,
  },
  css: schemeCss,
  nodes: {
    Blank: { kind: "blank", label: "blank", leaf: true },
    Symbol: atom("symbol"),
    Number: atom("number"),
    String: atom("string"),
    Boolean: atom("boolean"),
    Char: atom("char"),
    Quote: {
      kind: "quote",
      label: "quote",
      describe: "quote of ${datum}",
      keyword: "'",
      slots: [one("datum", 0)],
    },
    Quasiquote: {
      kind: "quote",
      label: "quasiquote",
      describe: "quasiquote of ${datum}",
      keyword: "`",
      slots: [one("datum", 0)],
    },
    Unquote: {
      kind: "quote",
      label: "unquote",
      describe: "unquote of ${datum}",
      keyword: ",",
      slots: [one("datum", 0)],
    },
    UnquoteSplicing: {
      kind: "quote",
      label: "unquote-splicing",
      describe: "unquote-splicing of ${datum}",
      keyword: ",@",
      slots: [one("datum", 0)],
    },
    Vector: {
      kind: "vector",
      label: "vector",
      describe: "vector with ${elements.length|element|elements}",
      keyword: "#",
      slots: [rest("elements")],
    },
    LineComment: comment,
    BlockComment: comment,
    DatumComment: comment,
    ParenList: {
      kind: "call",
      label: "call",
      describe: "a ${func} expression with ${args.length|input|inputs}",
      brackets: true,
      slots: [one("func", 0), rest("args")],
    },
    DefineValue: keyed(
      "define",
      "value definition",
      "define",
      "${name}: value definition",
      [one("name", 0), one("value", 1)]
    ),
    DefineFunction: keyed(
      "define",
      "function definition",
      "define",
      "${name}: function definition with ${params.describe}",
      [
        { name: "name", kind: "one", take: ["SplitHead"] },
        { name: "params", kind: "one", take: ["SplitRest"] },
        one("body", 2),
      ]
    ),
    DefineHeader: {
      kind: "header",
      label: "header",
      split: { rest: "DefineParams" },
    },
    DefineParams: {
      kind: "params",
      label: "arguments",
      describe: "${items.length|argument|arguments}: ${items.and}",
      openList: true,
      slots: [rest("items")],
    },
    DefineStruct: keyed(
      "struct",
      "structure definition",
      "define-struct",
      "${name}: structure definition with ${fields.describe}",
      [one("name", 0), one("fields", 1)]
    ),
    DefineValues: keyed(
      "define",
      "multiple value definition",
      "define-values",
      "define ${names.describe} from ${value}",
      [one("names", 0), one("value", 1)]
    ),
    ParamList: {
      kind: "params",
      label: "arguments",
      describe: "${items.length|argument|arguments}: ${items.and}",
      brackets: true,
      slots: [rest("items")],
    },
    Lambda: keyed(
      "lambda",
      "function",
      "lambda",
      "function of ${params} returning ${body}",
      [one("params", 0), one("body", 1)]
    ),
    LambdaGreek: keyed(
      "lambda",
      "function",
      "λ",
      "function of ${params} returning ${body}",
      [one("params", 0), one("body", 1)]
    ),
    Let: keyed("let", "let", "let", "let with ${bindings}, in ${body}", [
      one("bindings", 0),
      one("body", 1),
    ]),
    LetStar: keyed(
      "let",
      "let star",
      "let*",
      "let* with ${bindings}, in ${body}",
      [one("bindings", 0), one("body", 1)]
    ),
    Letrec: keyed(
      "let",
      "letrec",
      "letrec",
      "letrec with ${bindings}, in ${body}",
      [one("bindings", 0), one("body", 1)]
    ),
    BindingList: {
      kind: "bindings",
      label: "bindings",
      describe: "${items.length|binding|bindings}",
      brackets: true,
      slots: [rest("items", ["Binding"])],
    },
    Binding: {
      kind: "binding",
      label: "binding",
      describe: "${name} bound to ${value}",
      brackets: true,
      slots: [one("name", 0), one("value", 1)],
    },
    Local: keyed(
      "local",
      "local",
      "local",
      "local definitions ${defs}, in ${body}",
      [one("defs", 0), one("body", 1)]
    ),
    DefList: {
      kind: "definitions",
      label: "definitions",
      describe: "${items.length|definition|definitions}",
      brackets: true,
      slots: [rest("items")],
    },
    Cond: keyed(
      "cond",
      "cond",
      "cond",
      "cond with ${clauses.length|clause|clauses}",
      [rest("clauses", ["Clause"])]
    ),
    Clause: {
      kind: "clause",
      label: "clause",
      describe: "clause when ${test}",
      brackets: true,
      slots: [one("test", 0), rest("body")],
    },
    Case: keyed(
      "case",
      "case",
      "case",
      "case on ${expr} with ${clauses.length|clause|clauses}",
      [one("expr", 0), rest("clauses", ["CaseClause"])]
    ),
    CaseClause: {
      kind: "clause",
      label: "clause",
      describe: "clause for ${datums}",
      brackets: true,
      slots: [one("datums", 0), rest("body")],
    },
    DatumList: {
      kind: "datums",
      label: "choices",
      describe: "${items.length|choice|choices}",
      brackets: true,
      slots: [rest("items")],
    },
    If: keyed("if", "if", "if", "if ${test}, then ${then}, else ${else}", [
      one("test", 0),
      one("then", 1),
      one("else", 2),
    ]),
    Begin: keyed(
      "begin",
      "begin",
      "begin",
      "begin with ${body.length|expression|expressions}",
      [rest("body")]
    ),
    And: keyed("and", "and", "and", "and of ${args.length|input|inputs}", [
      rest("args"),
    ]),
    Or: keyed("or", "or", "or", "or of ${args.length|input|inputs}", [
      rest("args"),
    ]),
    When: keyed("when", "when", "when", "when ${test}", [
      one("test", 0),
      rest("body"),
    ]),
    Unless: keyed("when", "unless", "unless", "unless ${test}", [
      one("test", 0),
      rest("body"),
    ]),
    Require: keyed("require", "require", "require", "require ${items}", [
      rest("items"),
    ]),
    Provide: keyed("provide", "provide", "provide", "provide ${items}", [
      rest("items"),
    ]),
  },
  blank: "...",
  lineComment: ";",
  separators: { roots: "\n" },
  templates: {
    variable: { text: "(define ${name} ${value})", kind: "define" },
    function: { text: "(define (${name} ${param}) ${body})", kind: "define" },
    struct: { text: "(define-struct ${name} (${field}))", kind: "struct" },
    lambda: { text: "(lambda (${param}) ${body})", kind: "lambda" },
    call: { text: "(${func} ${arg})", kind: "call" },
    "if-else": { text: "(if ${test} ${then} ${else})", kind: "if" },
    cond: { text: "(cond [${test} ${result}] [else ${result}])", kind: "cond" },
    let: { text: "(let ([${name} ${value}]) ${body})", kind: "let" },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    boolean: { text: "#t", kind: "literal" },
    char: { text: "#\\a", kind: "literal" },
    symbol: { text: "x", kind: "literal" },
  },
  explain: explainWescheme,
};

/**
 * WeScheme's words in Spanish: a locale of its own, not part of the table, so a bundle that never names it does not carry it.
 * `withLocales(weschemeTable, { es: weschemeEs })`, then `ed.setLocale("es")` or the `locale` option.
 */
export const weschemeEs: Locale = {
  ...spanishWords,
  explain: (text: string, from?: number, to?: number) => {
    const m = explainWescheme(text, from, to);
    return m === undefined ? m : translateError(m);
  },
};

export { weschemePlt, weschemeClassroom } from "./registers";

export const wescheme6 = lezerLanguage(weschemeParser, weschemeTable);
