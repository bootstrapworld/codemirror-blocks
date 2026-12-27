// WebAssembly text (.wat, .wast) from a grammar of our own (wast.grammar). Raw trees: spec/constructs.test.ts.
import type { SyntaxNode } from "@lezer/common";
import {
  afterSpace,
  explainBrackets,
  leaf,
  lezerLanguage,
  lineSeparator,
  list,
  one,
  rows,
  statementsCss,
  type BlockRow,
  type BlockTable,
} from "@bootstrapworld/cm6-blocks";
import { adjustChanges } from "./changes";
import { parser } from "./parser";
import wastCss from "./wast.css";

type Slot = NonNullable<BlockRow["slots"]>[number];

/** a list with others after it: its first block goes right after what is before it */
const some = (name: string, take: string[]): Slot => ({
  ...list(name, take),
  first: afterSpace,
});
/** the same for a list of `(word ...)`: what is written without gets them, `i32` in the locals is `(local i32)` */
const forms = (slot: string, take: string[], word: string): Slot => ({
  ...list(slot, take),
  first: (snippet) =>
    /^\(/.test(snippet) ? ` ${snippet}` : ` (${word} ${snippet})`,
});
const name: Slot = {
  ...list("name", ["Name"]),
  first: (snippet) => (snippet.startsWith("$") ? " " : " $") + snippet,
};
const links: Slot = {
  ...list("links", ["ImportForm", "ExportForm"]),
  first: (snippet) =>
    /^\(/.test(snippet)
      ? ` ${snippet}`
      : ` (export ${/^"/.test(snippet) ? snippet : `"${snippet}"`})`,
};
/** `(param i32) (result i32)`, or the name of a type that says it */
const SIGNATURE = ["TypeForm", "ParamForm", "ResultForm"];
const signature = forms("signature", SIGNATURE, "param");
const all = (slot: string): Slot => list(slot, "*");
const NAMED = "[?name: ${name}]";
const TYPED = "[?signature:, ${signature.and}]";
const LINKED = "[?links:, ${links.and}]";

const row = (
  kind: string,
  label: string,
  describe: string,
  slots: Slot[],
  more: Partial<BlockRow> = {}
): BlockRow => ({ kind, label, describe, slots, ...more });
/** `(word ...)` */
const form = (
  kind: string,
  word: string,
  label: string,
  describe: string,
  slots: Slot[]
): BlockRow =>
  row(kind, label, describe, slots, { keyword: word, brackets: true });
/** `(word $name ...)`, said by its name and how much there is in it */
const named = (word: string, label: string, kind = "definition"): BlockRow =>
  form(kind, word, label, `${label}${NAMED}${LINKED}, \${parts.spaced}`, [
    name,
    links,
    all("parts"),
  ]);
/** `(word a b c)` */
const parts = (word: string, label: string, kind = "type"): BlockRow =>
  form(kind, word, label, `${label} \${parts.spaced}`, [all("parts")]);

const BODY = "${body.length|instruction|instructions}";
/** `block $l (result i32) ... end`; in parentheses it needs no `end` */
const structured = (word: string, flat: boolean): BlockRow =>
  row(
    word === "loop" ? "loop" : "sequence",
    word,
    `${word}${NAMED}${TYPED}: ${BODY}`,
    [
      name,
      forms("signature", [...SIGNATURE, "CatchForm"], "result"),
      flat ? some("body", []) : all("body"),
      ...(flat ? [closing] : []),
    ],
    { keyword: word, ...(flat ? { quiet: ["end"] } : { brackets: true }) }
  );
/** the name after `end`, which is there to be read and does nothing */
const closing: Slot = { ...list("closing", ["@after:end"]), first: false };
const instruction = (brackets: boolean): BlockRow =>
  row(
    "call",
    "instruction",
    "${func}[?args: ${args.spaced}]",
    [
      one("func", ["Op#0"]),
      brackets ? all("args") : { ...all("args"), first: afterSpace },
    ],
    { brackets }
  );
/** a part of an `if` or a `try` */
const part = (kind: string, word: string, brackets: boolean): BlockRow =>
  row(
    kind,
    word,
    `${word}${NAMED}: ${BODY}`,
    [name, brackets ? all("body") : { ...all("body"), first: afterSpace }],
    { keyword: word, brackets }
  );

/** the row of a `( ... )` by the word it starts with */
const FORMS: Record<string, string> = {
  module: "ModuleForm",
  func: "FuncForm",
  param: "ParamForm",
  result: "ResultForm",
  local: "LocalForm",
  import: "ImportForm",
  export: "ExportForm",
  type: "TypeForm",
  global: "GlobalForm",
  memory: "MemoryForm",
  table: "TableForm",
  elem: "ElemForm",
  data: "DataForm",
  start: "StartForm",
  tag: "TagForm",
  mut: "MutForm",
  ref: "RefForm",
  struct: "StructForm",
  array: "ArrayForm",
  field: "FieldForm",
  sub: "SubForm",
  rec: "RecForm",
  block: "BlockForm",
  loop: "LoopForm",
  try_table: "TryTableForm",
  if: "IfForm",
  then: "ThenForm",
  else: "ElseForm",
  do: "DoForm",
  catch: "CatchForm",
  catch_ref: "CatchForm",
  catch_all: "CatchForm",
  catch_all_ref: "CatchForm",
};
const wordOf = (n: SyntaxNode, text: string): string => {
  const word = n.getChild("FormWord");
  return word ? text.slice(word.from, word.to) : "";
};
const own = <T>(of: Record<string, T>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(of, key) ? of[key] : undefined;

/** the row of a node whose name does not say it */
function kindOf(n: SyntaxNode, text: string): string | undefined {
  switch (n.name) {
    case "Form":
      return n.getChild("Op") && !n.getChild("FormWord")
        ? n.firstChild?.nextSibling?.name === "Op"
          ? "Folded"
          : undefined
        : own(FORMS, wordOf(n, text));
    case "FormWord":
      // (the word of a form with a row of its own is no block)
      return own(FORMS, text.slice(n.from, n.to)) ? "KnownWord" : undefined;
    case "Type":
      return /^[if]\d+$/.test(text.slice(n.from, n.to))
        ? "NumberType"
        : undefined;
    case "Identifier":
      return n.prevSibling &&
        /^(FormWord|block|loop|if|else|try|try_table|catch)$/.test(
          n.prevSibling.name
        )
        ? "Name"
        : undefined;
    case "Block":
      return n.getChild("loop")
        ? "Loop"
        : n.getChild("try_table")
          ? "TryTable"
          : undefined;
    case "Catch":
      return n.getChild("catch_all") ? "CatchAll" : undefined;
    default:
      return undefined;
  }
}

const nodes: Record<string, BlockRow> = {
  Number: leaf("literal", "number", "number"),
  String: leaf("literal", "string", "string"),
  Identifier: leaf("literal", "name", "symbol"),
  Name: leaf("literal", "name", "symbol"),
  Setting: leaf("literal", "setting"),
  Keyword: leaf("literal", "word"),
  FormWord: leaf("literal", "word"),
  Op: leaf("literal", "instruction name", "symbol"),
  Type: leaf("type", "type"),
  NumberType: leaf("type", "type", "number"),
  ...rows(["LineComment", "BlockComment"], {
    ...leaf("comment", "comment"),
    topLevelOnly: true,
  }),

  // ---- the parts of a module ----
  ModuleForm: form(
    "module",
    "module",
    "module",
    `module${NAMED} with \${body.length|part|parts}`,
    [name, all("body")]
  ),
  FuncForm: form(
    "function",
    "func",
    "function",
    `function${NAMED}${LINKED}${TYPED}[?locals:, \${locals.and}][?body:: ${BODY}]`,
    [
      name,
      links,
      signature,
      forms("locals", ["LocalForm"], "local"),
      all("body"),
    ]
  ),
  ParamForm: form(
    "param",
    "param",
    "parameter",
    `parameter${NAMED} \${types.spaced}`,
    [name, all("types")]
  ),
  ResultForm: form("param", "result", "result", "result ${types.spaced}", [
    all("types"),
  ]),
  LocalForm: form(
    "local",
    "local",
    "local variable",
    `local variable${NAMED} \${types.spaced}`,
    [name, all("types")]
  ),
  ImportForm: form(
    "link",
    "import",
    "import",
    "import ${field} from ${module}[?what:: ${what}]",
    [one("module", ["#0"]), one("field", ["#1"]), all("what")]
  ),
  ExportForm: form(
    "link",
    "export",
    "export",
    "export as ${field}[?what:: ${what}]",
    [one("field", ["#0"]), all("what")]
  ),
  TypeForm: form(
    "type-definition",
    "type",
    "type",
    `type${NAMED}[?parts:: \${parts.and}]`,
    [name, all("parts")]
  ),
  GlobalForm: form(
    "definition",
    "global",
    "global variable",
    `global variable${NAMED}${LINKED}, \${type}[?value:, set to \${value.spaced}]`,
    [
      name,
      links,
      one("type", ["Type", "NumberType", "MutForm", "RefForm", "Keyword"]),
      all("value"),
    ]
  ),
  MemoryForm: named("memory", "memory"),
  TableForm: named("table", "table"),
  ElemForm: named("elem", "table elements"),
  DataForm: named("data", "data"),
  TagForm: named("tag", "tag"),
  StartForm: form("definition", "start", "start", "start with ${func}", [
    one("func", ["#0"]),
  ]),

  // ---- types ----
  MutForm: form("type", "mut", "mutable", "mutable ${type}", [
    one("type", ["#0"]),
  ]),
  RefForm: parts("ref", "reference"),
  ArrayForm: parts("array", "array"),
  SubForm: parts("sub", "subtype"),
  StructForm: form(
    "type",
    "struct",
    "structure",
    "structure with ${fields.length|field|fields}",
    [all("fields")]
  ),
  FieldForm: form("param", "field", "field", `field${NAMED} \${types.spaced}`, [
    name,
    all("types"),
  ]),
  RecForm: form(
    "type",
    "rec",
    "recursive types",
    "recursive types: ${fields.length|type|types}",
    [all("fields")]
  ),

  // ---- instructions ----
  Instruction: instruction(false),
  Folded: instruction(true),
  Block: structured("block", true),
  Loop: structured("loop", true),
  TryTable: structured("try_table", true),
  BlockForm: structured("block", false),
  LoopForm: structured("loop", false),
  TryTableForm: structured("try_table", false),
  If: row(
    "if",
    "if",
    `if${NAMED}${TYPED}: ${BODY}[?else:, \${else.describe}]`,
    [
      name,
      signature,
      some("body", []),
      {
        ...some("else", ["Else"]),
        first: (s) => (/^else\b/.test(s) ? ` ${s}` : ` else ${s}`),
      },
      closing,
    ],
    { keyword: "if", quiet: ["end"] }
  ),
  Else: part("branch", "else", false),
  IfForm: form(
    "if",
    "if",
    "if",
    `if${NAMED}${TYPED}[?test:, when \${test.and}][?then:, \${then.describe}][?else:, \${else.describe}]`,
    [
      name,
      signature,
      some("test", []),
      {
        ...some("then", ["ThenForm"]),
        required: true,
        blank: "(then)",
      },
      {
        ...list("else", ["ElseForm"]),
        first: (s) => (/^\(else\b/.test(s) ? ` ${s}` : ` (else ${s})`),
      },
    ]
  ),
  ThenForm: part("branch", "then", true),
  ElseForm: part("branch", "else", true),
  Try: row(
    "try",
    "try",
    `try${NAMED}${TYPED}: ${BODY}[?handlers:, \${handlers.length|handler|handlers}]`,
    [
      name,
      signature,
      some("body", []),
      {
        ...list("handlers", ["Catch", "CatchAll"]),
        first: (s) => (/^catch/.test(s) ? ` ${s}` : ` catch_all ${s}`),
      },
      closing,
      {
        ...list("target", ["@after:delegate"]),
        first: false,
        required: true,
        blank: "0",
      },
    ],
    { keyword: "try", quiet: ["end"] }
  ),
  Catch: part("catch", "catch", false),
  CatchAll: part("catch", "catch_all", false),
  DoForm: part("branch", "do", true),
  CatchForm: row(
    "catch",
    "catch",
    `catch${NAMED}[?body: \${body.spaced}]`,
    [name, all("body")],
    { brackets: true }
  ),
  Form: row(
    "form",
    "list",
    "${word}[?parts: with ${parts.length|part|parts}]",
    [{ ...one("word", ["FormWord"]), blank: "" }, all("parts")],
    { brackets: true }
  ),
};
// (`some("body", [])`: what no other slot takes)
for (const { slots } of Object.values(nodes))
  for (const s of slots ?? []) if (!s.take.length) s.take = "*";

/** the first block of a list that has others after it goes right after what is before the list, inside the parentheses */
const emptyChange: BlockTable["emptyChange"] = (slot, text, snippet) => {
  const { from, to, slots, kind, keyword, brackets } = slot.owner;
  const first = Object.values(nodes)
    .find(
      (r) =>
        r.kind === kind && r.keyword === keyword && !r.brackets === !brackets
    )
    ?.slots?.find((s) => s.name === slot.name)?.first;
  if (!first) return undefined;
  const word = /^\(?\s*[^\s()";]*/.exec(text.slice(from, to))!;
  const at = slots
    .slice(0, slots.indexOf(slot as (typeof slots)[number]))
    .flatMap((s) => s.nodes)
    .reduce((end, n) => Math.max(end, n.to), from + word[0].length);
  return { from: at, to: at, insert: first(snippet) };
};

export const wastTable: BlockTable = {
  lang: "wast",
  syntax: {
    pairs: { brackets: "(", quotes: '"' },
    blockComment: ["(;", ";)"],
    strings: '"',
    multiline: "",
  },
  lineComment: ";;",
  adjustChanges,
  emptyChange,
  explain: explainBrackets,
  damaged: (n, text) =>
    n.name === "BlockComment" && !text.slice(n.from, n.to).endsWith(";)"),
  css: statementsCss + wastCss,
  nodes,
  separators: { roots: "\n" },
  kindOf,
  separatorFor: lineSeparator(" "),
  statementSlots: ["roots", "body"],
  templates: {
    module: {
      text: "(module\n  (func $${name|main}))",
      kind: "module",
      stmt: true,
    },
    function: {
      text: "(func $${name|run} (param $${param|x} i32) (result i32)\n  (local.get $${param|x}))",
      kind: "function",
      stmt: true,
    },
    export: {
      text: '(export "${name|run}" (func $${name|run}))',
      kind: "link",
      stmt: true,
    },
    global: {
      text: "(global $${name|n} (mut i32) (i32.const 0))",
      kind: "definition",
      stmt: true,
    },
    memory: { text: "(memory 1)", kind: "definition", stmt: true },
    get: { text: "(local.get $${name|x})", kind: "call", stmt: true },
    set: {
      text: "(local.set $${name|x} ${value})",
      kind: "call",
      stmt: true,
    },
    add: { text: "(i32.add ${a} ${b})", kind: "call", stmt: true },
    call: { text: "(call $${name|run})", kind: "call", stmt: true },
    "if-else": {
      text: "(if ${test}\n  (then ${then})\n  (else ${else}))",
      kind: "if",
      stmt: true,
    },
    loop: {
      text: "(loop $${name|again}\n  ${body}\n  (br_if $${name|again} ${test}))",
      kind: "loop",
      stmt: true,
    },
    block: {
      text: "(block $${name|done}\n  ${body})",
      kind: "sequence",
      stmt: true,
    },
    constant: { text: "(i32.const 0)", kind: "call", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export const wastParser = parser;
export const wast = lezerLanguage(parser as never, wastTable);

export { wastEs } from "./spanish";
