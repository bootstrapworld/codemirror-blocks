// SCSS blocks from a grammar of our own (sass.grammar), over the rows that CSS has. Raw trees: spec/constructs.test.ts.
import type { SyntaxNode } from "@lezer/common";
import {
  afterSpace,
  between,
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
import {
  damaged,
  explainComment,
  namedColors,
  semicolons,
  styleRows,
  styleSheet,
} from "@bootstrapworld/cmb6-css";
import { parser } from "./parser";
import sassCss from "./sass.css";

type Slots = NonNullable<BlockRow["slots"]>;
type Groups = NonNullable<BlockRow["groups"]>;

const symbol = (label: string): BlockRow => leaf("literal", label, "symbol");
const body = list("body", ["Block"]);
/** what is in a body, as a sentence says it */
const items = "${body.length|item|items}";
/** the runs of values between commas in the list `slot`: a run of one value is that value */
const commaGroups = (slot: string, more: Partial<Groups> = {}): Groups => ({
  slot,
  row: "ValueGroup",
  sep: ",",
  bare: true,
  ...more,
});
const inArguments = commaGroups("args", { within: "ArgList" });
/** what a mixin is given; one that is given nothing has no `()` */
const args = { ...list("args", ["ArgList"]), first: between("(", ")") };

const atRule = (
  keyword: string,
  label: string,
  describe: string,
  slots: Slots,
  more: Partial<BlockRow> = {}
): BlockRow => ({ kind: "at-rule", label, keyword, describe, slots, ...more });

/** `@include`: with a block of its own, that can be given something (`using ($x)`) */
const include = (block: boolean, using: boolean): BlockRow =>
  atRule(
    "@include",
    "mixin use",
    `include \${name}[?args: with \${args}]${using ? ", using ${params}" : ""}${block ? `, around ${items}` : ""}`,
    [
      one("name", ["MixinName"]),
      args,
      ...(using ? [list("params", ["ParamList"])] : []),
      ...(block ? [body] : []),
    ],
    { groups: inArguments }
  );

/** a statement that is a word and the values after it */
const output = (word: string, describe: string): BlockRow =>
  atRule(
    `@${word}`,
    word,
    describe,
    [{ ...list("value", "*"), required: true }],
    { groups: commaGroups("value") }
  );

/** `$x: 1`; `comma`: a list with commas */
const setting = (comma: boolean): BlockRow => ({
  kind: comma ? "comma-declaration" : "declaration",
  label: comma ? "variable with a list" : "variable",
  describe: `set \${property} to \${value${comma ? "" : ".spaced"}}`,
  slots: [one("property", ["#0"]), { ...list("value", "*"), required: true }],
  ...(comma ? { groups: commaGroups("value", { after: ":" }) } : {}),
});

const paren = (comma: boolean): BlockRow => ({
  kind: comma ? "comma-paren" : "paren",
  label: comma ? "list" : "parentheses",
  describe: comma
    ? "list of ${parts.length|item|items}"
    : "${parts.spaced} in parentheses",
  slots: [list("parts", "*")],
  ...(comma ? { groups: commaGroups("parts") } : {}),
});

/** `@keyframes` for the browsers of long ago */
const prefixed = ["webkit", "moz", "o"].map((by) => `@-${by}-keyframes`);

const nodes: Record<string, BlockRow> = {
  ...styleRows,
  ...rows(
    ["SuffixedSelector", "PlaceholderSelector", "SelectorInterpolation"],
    leaf("selector", "selector")
  ),
  ...rows(
    ["ParenthesizedSelector", "RootQuery", "Layer"],
    leaf("query", "condition")
  ),
  SassVariableName: symbol("variable"),
  NamespacedVariable: symbol("variable"),
  Interpolation: symbol("inserted value"),
  MixinName: symbol("mixin name"),
  Prefix: symbol("prefix"),
  Star: symbol("no prefix"),
  ModuleName: symbol("module name"),
  LogicOp: leaf("operator", "operator"),
  LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
  ...rows(["Default", "Global", "Optional"], leaf("keyword", "flag")),
  UnaryExpression: {
    kind: "unary",
    label: "unary operation",
    describe: "${op} ${value}",
    slots: [{ ...one("op", ["#0"]), blank: "" }, one("value", ["#1"])],
  },
  ParenthesizedValue: paren(false),
  ListValue: paren(true),
  Map: {
    kind: "map",
    label: "map",
    describe: "map with ${entries.length|entry|entries}",
    slots: [list("entries", "*")],
  },
  MapEntry: {
    kind: "entry",
    label: "entry",
    describe: "${key} to ${value.spaced}",
    slots: [
      one("key", ["#0"]),
      { ...list("value", "*"), before: ": ", required: true },
    ],
  },
  Argument: {
    kind: "argument",
    label: "named argument",
    describe: "${name} is ${value.spaced}",
    slots: [one("name", ["#0"]), { ...list("value", "*"), before: ": " }],
  },
  SpreadArgument: {
    kind: "spread",
    label: "rest arguments",
    describe: "each of ${value.spaced}",
    shows: ["..."],
    slots: [{ ...list("value", "*"), required: true }],
  },
  // (`font: { family: x }`)
  NestedDeclaration: {
    kind: "nested-declaration",
    label: "nested properties",
    describe: `properties of \${property}: ${items}`,
    slots: [one("property", ["#0"]), body],
  },
  SetDeclaration: setting(false),
  ListSetDeclaration: setting(true),
  IncludeStatement: include(false, false),
  IncludeBlock: include(true, false),
  IncludeUsing: include(true, true),
  ContentStatement: atRule(
    "@content",
    "content",
    "the content[?args: with ${args}]",
    [args],
    { groups: inArguments }
  ),
  MixinStatement: atRule(
    "@mixin",
    "mixin",
    `mixin \${name}[?params: with \${params.length|parameter|parameters}]: ${items}`,
    [
      one("name", ["MixinName"]),
      { ...list("params", ["ParamList"]), first: between("(", ")") },
      body,
    ]
  ),
  FunctionStatement: atRule(
    "@function",
    "function",
    `function \${name} with \${params.length|parameter|parameters}: ${items}`,
    [one("name", ["Callee"]), list("params", ["ParamList"]), body]
  ),
  // (`@import "a", "b"`)
  ImportList: atRule("@import", "import", "import ${sources}", [
    { ...list("sources", "*"), required: true },
  ]),
  ...Object.fromEntries(
    prefixed.map((keyword) => [
      keyword,
      { ...styleRows.KeyframesStatement, keyword },
    ])
  ),
  UseStatement: atRule(
    "@use",
    "use",
    "use ${source}[?alias: as ${alias}][?with: with ${with}]",
    [
      one("source", ["#0"]),
      {
        ...list("alias", ["Star", "ModuleName"]),
        before: " as ",
        sep: " ",
      },
      { ...list("with", ["ArgList"]), before: " with ", first: withFirst },
    ]
  ),
  ForwardStatement: atRule(
    "@forward",
    "forward",
    "forward ${source}[?alias: as ${alias}][?names:, ${names.length|name|names}][?with: with ${with}]",
    [
      one("source", ["#0"]),
      { ...list("alias", ["Prefix"]), before: " as ", sep: " " },
      { ...list("names", "*"), required: true, first: false },
      { ...list("with", ["ArgList"]), before: " with ", first: withFirst },
    ]
  ),
  ExtendStatement: atRule(
    "@extend",
    "extend",
    "extend ${selectors}[?flag: ${flag}]",
    [
      { ...list("selectors", "*"), required: true },
      { ...list("flag", ["Optional"]), first: afterSpace },
    ]
  ),
  RootStatement: atRule(
    "@at-root",
    "at-root rule",
    `at the root[?selectors:, style \${selectors}] with ${items}`,
    [{ ...list("selectors", "*"), first: afterSpace }, body]
  ),
  ScopeStatement: atRule(
    "@scope",
    "scope rule",
    `scope[?query: \${query.joined| to |}] with ${items}`,
    [{ ...list("query", "*"), sep: " to ", first: afterSpace }, body]
  ),
  IfStatement: atRule(
    "@if",
    "if",
    `if \${test}: ${items}[?rest:, \${rest.describe}]`,
    [
      one("test", ["#0"]),
      body,
      { ...list("rest", ["ElseIf", "Else"]), sep: " ", first: afterIf },
    ]
  ),
  ElseIf: {
    kind: "branch",
    label: "else if",
    keyword: "@else if",
    describe: `else if \${test}: ${items}`,
    slots: [one("test", ["#0"]), body],
  },
  Else: {
    kind: "branch",
    label: "else",
    keyword: "@else",
    describe: `else: ${items}`,
    slots: [body],
  },
  ForStatement: atRule(
    "@for",
    "for loop",
    `for \${var} from \${from} to \${to}: ${items}`,
    [
      one("var", ["#0"]),
      { ...one("from", ["#1"]), before: " from " },
      { ...one("to", ["#2"]), before: " through ", or: ["to"] },
      body,
    ]
  ),
  EachStatement: atRule(
    "@each",
    "for-each loop",
    `for each \${vars.and} in \${value}: ${items}`,
    [
      { ...list("vars", ["@before:Keyword"]), required: true },
      { ...list("value", "*"), before: " in ", required: true },
      body,
    ],
    { groups: commaGroups("value", { within: "EachValues" }) }
  ),
  WhileStatement: atRule("@while", "while loop", `while \${test}: ${items}`, [
    one("test", ["#0"]),
    body,
  ]),
  debug: output("debug", "debug ${value}"),
  warn: output("warn", "warn ${value}"),
  error: output("error", "error ${value}"),
  return: output("return", "return ${value}"),
};

/** `with ($a: 1)`, after `as a` if there is that */
function withFirst(snippet: string): string {
  return " with " + between("(", ")")(snippet);
}
/** a branch, or the first block of an `@else` */
function afterIf(snippet: string): string {
  return /^@else\b/.test(snippet) ? " " + snippet : ` @else { ${snippet} }`;
}

const { changes, terminator } = semicolons({
  // (`#{$x}` is a part of a word)
  skip: /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|(?<=url\()[^)"']*|#\{[^{}]*\}/gi,
  isComment: (m) => /^\/[/*]/.test(m),
  // (an `@include` with nothing after it is not whole: its name follows)
  bare: /^@(?!(if|else|for|each|while|function|mixin|media|supports|(-\w+-)?keyframes|at-root|font-face|page)\b)(content$|[\w-]+[^\w-])/i,
  declaration: /^(?:[\w-]+\.)?\$?[\w-]+\s*:/,
  outside: (said) => /^([\w-]+\.)?\$/.test(said),
  bracedValues,
});

/** the declarations of `text` that have a block (`font: { family: x }`): no `;` cuts one in two */
function bracedValues(text: string): [number, number][] {
  const out: [number, number][] = [];
  parser.parse(text).iterate({
    enter: (n) => {
      if (n.name === "Declaration" && n.node.getChild("Block"))
        out.push([n.node.firstChild!.from, n.node.getChild("Block")!.from]);
    },
  });
  return out;
}

const hasComma = (n: SyntaxNode, within?: string): boolean =>
  !!(within ? n.getChild(within) : n)?.getChild(",");

/** the row of a node whose name does not say it */
function kindOf(n: SyntaxNode, text: string): string | undefined {
  switch (n.name) {
    case "ValueName":
      return namedColors.has(text.slice(n.from, n.to).toLowerCase())
        ? "ColorName"
        : undefined;
    case "Declaration":
      return n.getChild("Block")
        ? "NestedDeclaration"
        : hasComma(n)
          ? "ListDeclaration"
          : undefined;
    case "SetDeclaration":
      return hasComma(n) ? "ListSetDeclaration" : undefined;
    case "ParenthesizedValue":
      return hasComma(n) ? "ListValue" : undefined;
    case "CallExpression":
      return hasComma(n, "ArgList") ? "ListCall" : undefined;
    case "IncludeStatement":
      return n.getChild("Block")
        ? n.getChild("Keyword")
          ? "IncludeUsing"
          : "IncludeBlock"
        : undefined;
    case "ImportStatement":
      return hasComma(n) &&
        /^@\w+\s*(("[^"]*"|'[^']*'),?\s*)+;?$/.test(text.slice(n.from, n.to))
        ? "ImportList"
        : undefined;
    case "KeyframesStatement":
      return prefixed.find((word) => text.startsWith(word, n.from));
    case "Interpolation":
      return /^(RuleSet|ExtendStatement|RootStatement)$/.test(
        n.parent?.name ?? ""
      )
        ? "SelectorInterpolation"
        : undefined;
    case "OutputStatement":
      return n.firstChild
        ? text.slice(n.firstChild.from + 1, n.firstChild.to)
        : undefined;
    default:
      return undefined;
  }
}

/** the first value of a declaration goes before its `;` */
const emptyChange: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  text,
  snippet
) => {
  const { kind, from, to } = slot.owner;
  if (slot.name !== "value" || !/^(comma-)?declaration$/.test(kind))
    return undefined;
  const end = text[to - 1] === ";" ? to - 1 : to;
  const at = from + text.slice(from, end).trimEnd().length;
  return { from: at, to: end, insert: " " + snippet };
};

export const sassTable: BlockTable = {
  lang: "sass",
  syntax: {
    pairs: { quotes: "'\"" },
    blockComment: ["/*", "*/"],
    strings: "\"'",
    multiline: "",
  },
  lineComment: "//",
  adjustChanges: changes,
  damaged,
  explain: explainComment,
  terminator,
  css:
    statementsCss +
    String(styleSheet).replace(/\.blocks-lang-css/g, ".blocks-lang-sass") +
    sassCss,
  nodes,
  opaque: ["BracketedValue"],
  separators: {
    selectors: ", ",
    sources: ", ",
    query: ", ",
    value: " ",
    args: ", ",
    params: ", ",
    with: ", ",
    names: ", ",
    entries: ", ",
    parts: " ",
    vars: ", ",
    roots: "\n",
  },
  kindOf,
  emptyChange,
  separatorFor: (slot, text) => {
    const { kind } = slot.owner;
    // (one value of a call can be the first of several; `rgb(0 0 0)` has no commas)
    if (kind === "call" && slot.name === "args")
      return slot.nodes.length > 1 ? " " : ", ";
    if (kind.startsWith("comma-")) return ", ";
    if (kind === "at-rule" && slot.name === "value") return ", ";
    return lineSeparator(" ")(slot, text);
  },
  statementSlots: ["body", "roots"],
  templates: {
    rule: {
      text: "${selector|div} {\n  ${property|color}: ${value|red};\n}",
      kind: "rule",
      stmt: true,
    },
    declaration: {
      text: "${property|color}: ${value|red};",
      kind: "declaration",
      stmt: true,
    },
    variable: {
      text: "$${name|x}: ${value|1px};",
      kind: "declaration",
      stmt: true,
    },
    mixin: {
      text: "@mixin ${name|theme}($${param|color}) {\n  ${property|color}: $${param|color};\n}",
      kind: "at-rule",
      stmt: true,
    },
    include: {
      text: "@include ${name|theme}(${value|red});",
      kind: "at-rule",
      stmt: true,
    },
    extend: {
      text: "@extend ${selector|.button};",
      kind: "at-rule",
      stmt: true,
    },
    function: {
      text: "@function ${name|double}($${param|n}) {\n  @return $${param|n} * 2;\n}",
      kind: "at-rule",
      stmt: true,
    },
    "if-else": {
      text: "@if ${test} {\n  ${property|color}: ${value|red};\n} @else {\n  ${property|color}: ${other|blue};\n}",
      kind: "at-rule",
      stmt: true,
    },
    for: {
      text: "@for $${name|i} from 1 through 3 {\n  .${item|item}-#{$${name|i}} {\n    width: 10px * $${name|i};\n  }\n}",
      kind: "at-rule",
      stmt: true,
    },
    each: {
      text: "@each $${name|size} in ${values|small, large} {\n  .#{$${name|size}} {}\n}",
      kind: "at-rule",
      stmt: true,
    },
    media: {
      text: "@media (min-width: ${width|600px}) {\n  ${selector|div} {}\n}",
      kind: "at-rule",
      stmt: true,
    },
    use: { text: '@use "${name|sass:math}";', kind: "at-rule", stmt: true },
    map: { text: "(${key|small}: ${value|10px})", kind: "map" },
    call: { text: "${name|rgb}(0, 0, 0)", kind: "comma-call" },
    number: { text: "10px", kind: "literal" },
    color: { text: "#336699", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export const sassParser = parser;
export const sass = lezerLanguage(parser as never, sassTable);
