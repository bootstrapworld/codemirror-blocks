// PHP blocks from a grammar of our own (php.grammar). Raw trees: spec/constructs.test.ts.
import type { SyntaxNode } from "@lezer/common";
import {
  afterElse,
  afterSpace,
  afterWord,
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
import { adjustChanges, terminator } from "./changes";
import { emptyChange } from "./empty";
import { parser } from "./parser";
import { COLON } from "./statement-forms";
import phpCss from "./php.css";

type Slots = NonNullable<BlockRow["slots"]>;

// (a type is one block, read and edited as its text)
const typeNodes = [
  "NamedType",
  "UnionType",
  "IntersectionType",
  "OptionalType",
  "ParenthesizedType",
];
/** the rows of the types whose values have a colour (numbers, strings, booleans): picked by `kindOf` */
const typeFamilies: Record<string, string> = {
  TypeNumber: "number",
  TypeString: "string",
  TypeBool: "boolean",
};
const typeTakes = [...typeNodes, ...Object.keys(typeFamilies)];
const typeFamily = (type: string): string | undefined =>
  /^\??\s*(int|float)$/i.test(type)
    ? "TypeNumber"
    : /^\??\s*string$/i.test(type)
      ? "TypeString"
      : /^\??\s*(bool|true|false)$/i.test(type)
        ? "TypeBool"
        : undefined;

const symbol = (label: string): BlockRow => leaf("literal", label, "symbol");
/** the attributes and modifiers before a declaration are one block, edited as text */
const modifiers = list("modifiers", ["Modifiers"]);
const MODS = "[?modifiers:${modifiers} ]";
const name = one("name", ["Name", "QualifiedName"]);
/** the name of a declaration (the types and bases after it have names too) */
const own = one("name", ["Name#0"]);
const params = list("params", ["ParamList"]);
const PARAMS = "${params.length|parameter|parameters}";
/** the type before a name, or after the `:` of a function */
const type = list("type", typeTakes);
const returns: Slots[number] = { ...type, before: ": " };
const RETURNS = "[?type:, returning ${type}]";
const names = { ...list("names", "*"), required: true };
const args = list("args", ["ArgList"]);
const ARGS = "${args.length|argument|arguments}";
/** a body that is one statement, a block or, after a `:`, statements up to an `endif` or its like */
const body: Slots[number] = { ...one("body", []), take: "*", blank: "{ }" };
const block = { ...one("body", ["Block"]), blank: "{ }" };
const extending = {
  ...list("base", ["BaseClause"]),
  before: " extends ",
  first: afterWord("extends"),
};
const implementing = {
  ...list("implements", ["ClassInterfaceClause"]),
  before: " implements ",
  first: afterWord("implements"),
};
/** the parts of a sentence for the slots that a row has */
const parts = (slots: Slots, words: Record<string, string>): string =>
  slots.map((s) => words[s.name] ?? "").join("");
const BASES = {
  base: "[?base:, extending ${base}]",
  implements: "[?implements:, as ${implements}]",
  uses: "[?uses:, using ${uses}]",
};

const row = (
  kind: string,
  label: string,
  describe: string,
  slots: Slots,
  more: Partial<BlockRow> = {}
): BlockRow => ({ kind, label, describe, slots, ...more });
/** a statement that is a keyword and what it takes */
const worded = (
  kind: string,
  keyword: string,
  describe: string,
  slots: Slots,
  label = keyword
): BlockRow => row(kind, label, describe, slots, { keyword });

const stmts = (
  kind: string,
  label: string,
  singular: string,
  plural: string,
  blank = "{ }"
): BlockRow =>
  row(
    kind,
    label,
    `\${body.length|${singular}|${plural}}`,
    [list("body", "*")],
    { blank }
  );

const typeDeclaration = (
  keyword: string,
  bases: Slots,
  kind = "type-definition"
): BlockRow =>
  row(
    kind,
    keyword,
    `${MODS}${keyword} \${name}${parts(bases, BASES)}: \${body.describe}`,
    [
      modifiers,
      own,
      ...bases,
      { ...one("body", ["DeclarationList", "EnumBody"]), blank: "{ }" },
    ],
    { shows: [":"] }
  );

/** `body`: a method that is only declared (in an interface, or `abstract`) has none */
const callable = (label: string, bodied: boolean): BlockRow =>
  row(
    "method",
    label,
    `${MODS}${label} \${name} with ${PARAMS}${RETURNS}`,
    [modifiers, own, params, returns, ...(bodied ? [block] : [])],
    { shows: ["&"] }
  );

const ifRow = worded("if", "if", "if ${test}[?else:, ${else.describe}]", [
  one("test", ["#0"]),
  { ...one("then", ["#1"]), blank: "{ }" },
  {
    ...list("else", ["ElseIf", "Else"]),
    sep: " ",
    first: (snippet) =>
      /^else/.test(snippet) ? " " + snippet : afterElse(";")(snippet),
  },
]);
const elseIf = (keyword: string): BlockRow =>
  worded("branch", keyword, "else if ${test}: ${body.describe}", [
    one("test", ["#0"]),
    { ...body, take: ["#1"] },
  ]);

const declarator = (label: string, blank: string): BlockRow =>
  row("variable", label, "${name}[?value:, set to ${value}]", [
    { ...one("name", ["#0"]), blank },
    { ...list("value", ["@after:AssignOp"]), before: " = " },
  ]);

const update = (postfix: boolean): BlockRow => {
  const op = { ...one("op", ["ArithOp"]), blank: "" };
  return row(
    "update",
    "update",
    postfix ? "${value} ${op}" : "${op} ${value}",
    postfix ? [one("value", ["#0"]), op] : [op, one("value", ["#1"])]
  );
};

const assignment = (label: string, describe: string, op: Slots): BlockRow =>
  row("assign", label, describe, [
    { ...one("target", ["#0"]), blank: "$___" },
    ...op,
    {
      ...one("value", [op.length ? "#2" : "#1"]),
      ...(op.length ? {} : { before: " = " }),
    },
  ]);

/** `?->` and `::` are the same block as `->`, written differently */
const access = (label: string, describe: string, dot: string): BlockRow =>
  row("member", label, describe, [
    one("object", ["#0"]),
    { ...one("field", ["#1"]), before: dot },
  ]);

/** an expression that is a word and what it takes */
const prefixed = (kind: string, word: string, label = word): BlockRow =>
  worded(kind, word, `${label} \${value}`, [one("value", ["#0"])], label);

const functionExpression = (
  kind: string,
  label: string,
  keyword: string,
  slots: Slots
): BlockRow =>
  row(
    kind,
    label,
    `${label} with ${PARAMS}${RETURNS}${parts(slots, BASES)}: \${body.describe}`,
    slots,
    { keyword, modifiers: ["static"], shows: ["&"] }
  );

const plain: Record<string, BlockRow> = {
  Integer: leaf("literal", "number", "number"),
  Float: leaf("literal", "number", "number"),
  String: leaf("literal", "string", "string"),
  HeredocString: leaf("literal", "text", "string"),
  ShellExpression: leaf("literal", "shell command", "string"),
  Boolean: leaf("literal", "boolean", "boolean"),
  null: leaf("literal", "null"),
  VariableName: symbol("variable"),
  DynamicVariable: symbol("variable variable"),
  Name: symbol("name"),
  QualifiedName: symbol("qualified name"),
  UsePrefix: symbol("namespace"),
  Alias: symbol("name"),
  UseKind: leaf("keyword", "kind of name"),
  Visibility: leaf("keyword", "visibility"),
  Modifiers: leaf("keyword", "modifiers"),
  MatchDefault: leaf("keyword", "default"),
  ...rows(typeNodes, leaf("type", "type")),
  ...Object.fromEntries(
    Object.entries(typeFamilies).map(([key, family]) => [
      key,
      leaf("type", "type", family),
    ])
  ),
  CastType: leaf("type", "type"),
  ...rows(
    ["ArithOp", "ConcatOp", "CompareOp", "LogicOp", "BitOp", "ControlOp"],
    leaf("operator", "operator")
  ),
  UpdateOp: { ...leaf("operator", "operator"), blank: "=" },
  LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
  BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },

  // ---- the text outside PHP ----
  Html: row(
    "html",
    "page text",
    "page text: ${parts.length|piece|pieces}",
    [list("parts", "*")],
    { quiet: ["php"] }
  ),
  HtmlText: leaf("text", "text of the page"),
  HtmlEcho: row("echo", "output in the page", "output ${values}", [
    { ...list("values", "*"), required: true },
  ]),

  // ---- statements ----
  Block: stmts("block", "block", "statement", "statements"),
  ColonBlock: stmts("block", "block", "statement", "statements", ":"),
  ExpressionStatement: row("statement", "statement", "${expr.describe}", [
    one("expr", ["#0"]),
  ]),
  EchoStatement: worded("echo", "echo", "echo ${values}", [
    { ...list("values", "*"), required: true },
  ]),
  IfStatement: ifRow,
  ElseIf: elseIf("elseif"),
  ElseIfWords: elseIf("else if"),
  Else: worded("branch", "else", "else: ${body.describe}", [
    { ...body, take: ["#0"] },
  ]),
  SwitchStatement: worded(
    "switch",
    "switch",
    "switch on ${test}: ${body.describe}",
    [one("test", ["#0"]), { ...one("body", ["SwitchBlock"]), blank: "{ }" }]
  ),
  SwitchBlock: stmts("switchbody", "cases", "case", "cases"),
  CaseStatement: worded(
    "case",
    "case",
    "case ${test}: ${body.length|statement|statements}",
    [one("test", ["#0"]), list("body", "*")]
  ),
  DefaultStatement: worded(
    "case",
    "default",
    "default case: ${body.length|statement|statements}",
    [list("body", "*")],
    "default case"
  ),
  WhileStatement: worded("while", "while", "while ${test}: ${body.describe}", [
    one("test", ["#0"]),
    body,
  ]),
  DoStatement: worded(
    "do",
    "do",
    "do ${body.describe}, while ${test}",
    [
      { ...body, take: ["#0"] },
      { ...one("test", ["#1"]), before: " while " },
    ],
    "do-while"
  ),
  ForStatement: worded(
    "for",
    "for",
    "for loop[?parts: over ${parts.header}]: ${body.describe}",
    [{ ...list("parts", ["ForSpec"]), places: ";" }, body],
    "for loop"
  ),
  SequenceExpression: row("sequence", "sequence", "${items.and}", [
    { ...list("items", "*"), required: true },
  ]),
  ForeachStatement: worded(
    "for",
    "foreach",
    "for each ${item} of ${iterable}: ${body.describe}",
    [one("iterable", ["#0"]), { ...one("item", ["#1"]), before: " as " }, body],
    "for-each loop"
  ),
  ReturnStatement: worded("return", "return", "return[?value: ${value}]", [
    list("value", "*"),
  ]),
  BreakStatement: worded("jump", "break", "break[?value: out of ${value}]", [
    list("value", "*"),
  ]),
  ContinueStatement: worded(
    "jump",
    "continue",
    "continue[?value: with loop ${value}]",
    [list("value", "*")]
  ),
  GotoStatement: worded("jump", "goto", "go to ${label}", [
    one("label", ["#0"]),
  ]),
  LabelStatement: row(
    "label",
    "label",
    "label ${name}",
    [one("name", ["#0"])],
    { shows: [":"] }
  ),
  TryStatement: worded(
    "try",
    "try",
    "try: ${body.describe}[?handlers:, ${handlers.length|handler|handlers}]",
    [
      { ...one("body", ["Block#0"]), blank: "{ }" },
      {
        ...list("handlers", ["CatchClause", "FinallyClause"]),
        sep: " ",
        first: afterSpace,
      },
    ]
  ),
  CatchClause: worded(
    "catch",
    "catch",
    "catch ${type}[?name: as ${name}]: ${body.describe}",
    [
      one("type", typeTakes),
      { ...list("name", ["VariableName"]), first: afterSpace },
      block,
    ]
  ),
  FinallyClause: worded("finally", "finally", "finally: ${body.describe}", [
    block,
  ]),
  DeclareStatement: worded(
    "declare",
    "declare",
    "declare ${settings}[?body:: ${body.describe}]",
    [
      { ...list("settings", ["Directive"]), required: true, blank: "___ = 1" },
      list("body", "*"),
    ]
  ),
  Directive: row("setting", "setting", "${name} is ${value}", [
    one("name", ["#0"]),
    { ...one("value", ["#1"]), before: "=" },
  ]),
  UnsetStatement: worded("call", "unset", "unset ${names.and}", [names]),
  GlobalDeclaration: worded("declare", "global", "global ${names.and}", [
    { ...names, blank: "$___" },
  ]),
  FunctionStaticDeclaration: worded(
    "declare",
    "static",
    "static ${vars.describe}",
    [{ ...list("vars", "*"), required: true, blank: "$___" }],
    "static variable"
  ),

  // ---- names ----
  NamespaceDefinition: worded("namespace", "namespace", "namespace ${name}", [
    name,
  ]),
  NamespaceBlock: worded(
    "namespace",
    "namespace",
    "namespace[?name: ${name}]: ${body.describe}",
    [{ ...list("name", ["Name", "QualifiedName"]), first: afterSpace }, block]
  ),
  NamespaceUseDeclaration: worded(
    "import",
    "use",
    "use [?kind:${kind} ][?prefix:from ${prefix} ]${names.and}",
    [
      { ...list("kind", ["UseKind#0"]), first: false },
      {
        ...list("prefix", ["UsePrefix"]),
        required: true,
        blank: "___\\",
        first: false,
      },
      { ...list("names", ["UseClause"]), required: true },
    ]
  ),
  UseClause: row(
    "import-name",
    "imported name",
    "[?kind:${kind} ]${name}[?alias: as ${alias}]",
    [
      { ...list("kind", ["UseKind"]), first: false },
      name,
      {
        ...list("alias", ["Alias"]),
        before: " as ",
        first: afterWord("as"),
      },
    ]
  ),

  // ---- declarations ----
  FunctionDefinition: {
    ...callable("function", true),
    kind: "function",
  },
  MethodDeclaration: callable("method", true),
  MethodSignature: callable("method signature", false),
  Parameter: row(
    "parameter",
    "parameter",
    `${MODS}parameter [?type:\${type} ]\${name}[?value:, default \${value}]`,
    [
      modifiers,
      type,
      { ...one("name", ["VariableName"]), blank: "$___" },
      { ...list("value", ["@after:AssignOp"]), before: " = " },
      { ...list("hooks", ["PropertyHooks"]), first: false },
    ],
    { shows: ["&", "..."] }
  ),
  ClassDeclaration: typeDeclaration("class", [extending, implementing]),
  InterfaceDeclaration: typeDeclaration(
    "interface",
    [extending],
    "interface-definition"
  ),
  TraitDeclaration: typeDeclaration("trait", []),
  EnumDeclaration: typeDeclaration("enum", [
    { ...type, before: ": " },
    implementing,
  ]),
  DeclarationList: stmts("classbody", "class body", "member", "members"),
  EnumBody: stmts("classbody", "enum body", "member", "members"),
  EnumCase: row(
    "enum-case",
    "enum case",
    `${MODS}case \${name}[?value:, equal to \${value}]`,
    [modifiers, name, { ...list("value", ["@after:AssignOp"]), before: " = " }]
  ),
  PropertyDeclaration: row(
    "property",
    "property",
    `${MODS}property [?type:\${type} ]\${vars.describe}[?hooks:, with \${hooks.length|hook|hooks}]`,
    [
      { ...modifiers, required: true, blank: "var" },
      type,
      {
        ...list("vars", ["VariableDeclarator", "ConstDeclarator"]),
        required: true,
        blank: "$___",
      },
      { ...list("hooks", ["PropertyHooks"]), first: false },
    ]
  ),
  ConstDeclaration: row(
    "constant",
    "constant",
    `${MODS}constant [?type:\${type} ]\${vars.describe}`,
    [
      modifiers,
      type,
      {
        ...list("vars", ["VariableDeclarator", "ConstDeclarator"]),
        required: true,
        blank: "___ = ___",
      },
    ]
  ),
  VariableDeclarator: declarator("variable", "$___"),
  ConstDeclarator: declarator("constant", "___"),
  PropertyHook: row(
    "accessor",
    "property hook",
    `${MODS}\${name}[?params: with ${PARAMS}][?body:: \${body.describe}]`,
    [
      modifiers,
      own,
      params,
      { ...list("body", "*"), required: true, blank: "{ }" },
    ],
    { shows: ["&", "=>"] }
  ),
  UseDeclaration: worded(
    "import",
    "use",
    "use trait ${names.and}[?rules: with ${rules.length|rule|rules}]",
    [
      { ...list("names", ["Name", "QualifiedName"]), required: true },
      { ...list("rules", ["UseList"]), first: false },
    ],
    "use of a trait"
  ),
  UseInsteadOfClause: row(
    "trait-rule",
    "trait rule",
    "${method} instead of ${names.and}",
    [
      one("method", ["#0"]),
      { ...list("names", "*"), before: " insteadof ", required: true },
    ]
  ),
  UseAsClause: row(
    "trait-rule",
    "trait rule",
    "${method} as [?visibility:${visibility} ]${name}",
    [
      one("method", ["#0"]),
      {
        ...list("visibility", ["Visibility"]),
        before: " as ",
        first: false,
      },
      { ...list("name", ["#1", "#2"]), before: " as ", first: false },
    ]
  ),

  // ---- expressions ----
  BinaryExpression: row("binary", "operation", "${left} ${rest.spaced}", [
    one("left", ["#0"]),
    { ...list("rest", "*"), operands: true },
  ]),
  UnaryExpression: row("unary", "unary operation", "${op} ${value}", [
    {
      ...one("op", ["ArithOp", "LogicOp", "ControlOp"]),
      blank: "",
    },
    one("value", ["#1"]),
  ]),
  PrefixUpdate: update(false),
  PostfixUpdate: update(true),
  AssignmentExpression: assignment(
    "assignment",
    "set ${target} to ${value}",
    []
  ),
  UpdateAssignment: assignment(
    "compound assignment",
    "${target} ${op} ${value}",
    [one("op", ["UpdateOp"])]
  ),
  ConditionalExpression: row(
    "conditional",
    "conditional",
    "if ${test}, then ${then}, else ${else}",
    [
      one("test", ["#0"]),
      { ...one("then", ["#2"]), before: " ? " },
      { ...one("else", ["#3"]), before: " : " },
    ]
  ),
  ElvisExpression: row(
    "conditional",
    "conditional",
    "${test}, or else ${else}",
    [one("test", ["#0"]), { ...one("else", ["#2"]), before: " ?: " }]
  ),
  MatchExpression: worded(
    "match",
    "match",
    "match ${test}: ${arms.length|choice|choices}",
    [one("test", ["#0"]), list("arms", ["MatchBlock"])]
  ),
  MatchArm: row("rule", "choice", "${values.and}: ${result}", [
    { ...list("values", "*"), required: true },
    { ...one("result", ["@after:=>"]), before: " => " },
  ]),
  CastExpression: row("cast", "cast", "${value} cast to ${type}", [
    { ...one("type", ["#0"]), blank: "" },
    one("value", ["#1"]),
  ]),
  IncludeExpression: row(
    "include",
    "include",
    "${keyword} ${value}",
    [one("value", ["#0"])],
    { keyword: "$first" }
  ),
  CloneExpression: prefixed("unary", "clone"),
  PrintIntrinsic: prefixed("echo", "print"),
  ThrowExpression: prefixed("throw", "throw"),
  YieldFrom: prefixed("yield", "yield from"),
  YieldExpression: worded("yield", "yield", "yield[?value: ${value}]", [
    { ...list("value", "*"), first: afterSpace },
  ]),
  ParenthesizedExpression: row(
    "paren",
    "parentheses",
    "${value} in parentheses",
    [one("value", ["#0"])]
  ),
  DynamicMemberName: row(
    "computed",
    "computed name",
    "the one called ${value}",
    [one("value", ["#0"])]
  ),
  FunctionExpression: functionExpression(
    "lambda",
    "anonymous function",
    "function",
    [
      params,
      {
        ...list("uses", ["UseVariables"]),
        before: " use ",
      },
      returns,
      block,
    ]
  ),
  ArrowFunction: functionExpression("arrow", "arrow function", "fn", [
    params,
    returns,
    { ...one("body", ["@after:=>"]), before: " => " },
  ]),
  NewExpression: worded(
    "new",
    "new",
    `new \${type} with ${ARGS}`,
    [one("type", ["#0"]), args],
    "new object"
  ),
  AnonymousClass: row(
    "anonymous-class",
    "anonymous class",
    `new ${MODS}class with ${ARGS}${BASES.base}${BASES.implements}: \${body.describe}`,
    [
      { ...modifiers, first: false },
      args,
      { ...extending, first: false },
      { ...implementing, first: false },
      { ...one("body", ["DeclarationList"]), blank: "{ }" },
    ]
  ),
  CallExpression: row("call", "call", `call to \${func} with ${ARGS}`, [
    one("func", ["#0"]),
    args,
  ]),
  NamedArgument: row("argument", "named argument", "${name}: ${value}", [
    one("name", ["#0"]),
    one("value", ["#1"]),
  ]),
  SpreadArgument: row(
    "spread",
    "spread",
    "[?value:each of ${value}]",
    [list("value", "*")],
    { shows: ["..."] }
  ),
  Reference: row(
    "reference",
    "reference",
    "reference to ${value}",
    [one("value", ["#0"])],
    { shows: ["&"] }
  ),
  Pair: row("pair", "pair", "${key} to ${value}", [
    one("key", ["#0"]),
    { ...one("value", ["#1"]), before: " => " },
  ]),
  ArrayExpression: row(
    "array",
    "array",
    "array of ${elements.length|item|items}",
    [list("elements", "*")]
  ),
  ListExpression: row("array", "list", "list of ${elements.and}", [
    list("elements", "*"),
  ]),
  SubscriptExpression: row(
    "index",
    "array element",
    "${object}[?index: at ${index}]",
    [one("object", ["#0"]), list("index", ["#1"])]
  ),
  MemberExpression: access("member", "${field} of ${object}", "->"),
  NullMember: access(
    "safe member",
    "${field} of ${object}, if there is one",
    "?->"
  ),
  ScopedExpression: access("class member", "${field} of ${object}", "::"),
};

/** in that form an empty body is a `:`, and an `else` has one */
const colonRow = (r: BlockRow): BlockRow => ({
  ...r,
  slots: r.slots?.map((s) =>
    s.blank === "{ }"
      ? { ...s, blank: ":" }
      : s.name === "else"
        ? {
            ...s,
            first: (snippet) =>
              /^else/.test(snippet)
                ? " " + snippet
                : ` else: ${snippet}${/[;}]$/.test(snippet) ? "" : ";"}`,
          }
        : s
  ),
});
const nodes: Record<string, BlockRow> = {
  ...plain,
  ...Object.fromEntries(
    COLON.map((form) => [`Colon${form}`, colonRow(plain[form])])
  ),
};

/** the row of a node whose name does not say it */
function kindOf(n: SyntaxNode, text: string): string | undefined {
  switch (n.name) {
    case "NamedType":
    case "OptionalType":
      return typeFamily(text.slice(n.from, n.to));
    case "ElseIf":
      return n.getChild("if")
        ? "ElseIfWords"
        : n.getChild("ColonBlock")
          ? "ColonElseIf"
          : undefined;
    case "MethodDeclaration":
      return n.getChild("Block") ? undefined : "MethodSignature";
    case "NamespaceDefinition":
      return n.getChild("Block") ? "NamespaceBlock" : undefined;
    case "MemberExpression":
      return n.getChild("?->") ? "NullMember" : undefined;
    default:
      return COLON.includes(n.name) && n.getChild("ColonBlock")
        ? `Colon${n.name}`
        : undefined;
  }
}

/** what closes the string `text`, if nothing does */
const unclosed = (node: string, text: string): string | undefined => {
  if (node === "String")
    return /[^\\](\\\\)*['"]$/.test(text.replace(/^[bB]/, ""))
      ? undefined
      : "quote";
  if (node !== "HeredocString") return undefined;
  const tag = /^<<<[ \t]*["']?([^\s"']+)/.exec(text)![1];
  return new RegExp(`\n[ \t]*${tag}$`).test(text) ? undefined : tag;
};

export const phpTable: BlockTable = {
  lang: "php",
  syntax: {
    pairs: { quotes: "\"'`" },
    blockComment: ["/*", "*/"],
    strings: "\"'`",
    multiline: "\"'`",
    stringPrefix: /[bB]$/,
  },
  lineComment: "//",
  otherLineComment: /#(?!\[)/,
  adjustChanges,
  terminator,
  damaged: (n, text) =>
    /^(String|HeredocString)$/.test(n.name) &&
    !!unclosed(n.name, text.slice(n.from, n.to)),
  explain: (text, from, to) => {
    const said = text.slice(from, to);
    const missing = /^b?['"]/i.test(said)
      ? unclosed("String", said)
      : said.startsWith("<<<")
        ? unclosed("HeredocString", said)
        : undefined;
    return missing
      ? `The text on line ${text.slice(0, from).split("\n").length} has no end: it needs ${missing === "quote" ? "a closing quote" : `a line with ${missing}`}`
      : undefined;
  },
  css: statementsCss + phpCss,
  nodes,
  quiet: ["php"],
  opaque: ["Interpolation"],
  separators: {
    args: ", ",
    params: ", ",
    elements: ", ",
    names: ", ",
    values: ", ",
    vars: ", ",
    uses: ", ",
    items: ", ",
    settings: ", ",
    base: ", ",
    implements: ", ",
    rules: " ",
    parts: "",
    roots: "\n",
  },
  kindOf,
  emptyChange,
  separatorFor: (slot, text) => {
    if (slot.name === "parts" && slot.owner.kind === "for") return "; ";
    // (the choices of a `match`, and the items of an array, each start a line when the first does)
    if (/^(arms|elements)$/.test(slot.name) && slot.nodes.length) {
      const at = slot.nodes[0].from;
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      return before.trim() ? ", " : ",\n" + before;
    }
    return lineSeparator(" ")(slot, text);
  },
  statementSlots: ["body", "roots"],
  statementSuffix: ";",
  templates: {
    variable: {
      text: "$${name|x} = ${value};",
      kind: "statement",
      stmt: true,
    },
    echo: { text: "echo ${value};", kind: "echo", stmt: true },
    function: {
      text: "function ${name|run}($${param|x}) {\n    return ${value};\n}",
      kind: "function",
      stmt: true,
    },
    call: { text: "${name|run}(${arg})", kind: "call" },
    "if-else": {
      text: "if (${test}) {\n    ${then};\n} else {\n    ${else};\n}",
      kind: "if",
      stmt: true,
    },
    foreach: {
      text: "foreach ($${items|items} as $${item|item}) {\n    ${body};\n}",
      kind: "for",
      stmt: true,
    },
    for: {
      text: "for ($i = 0; $i < ${n}; $i++) {\n    ${body};\n}",
      kind: "for",
      stmt: true,
    },
    while: {
      text: "while (${test}) {\n    ${body};\n}",
      kind: "while",
      stmt: true,
    },
    switch: {
      text: "switch (${value}) {\n    case ${label|1}:\n        break;\n}",
      kind: "switch",
      stmt: true,
    },
    class: {
      text: "class ${name|Player} {\n    public $${field|score} = 0;\n}",
      kind: "type-definition",
      stmt: true,
    },
    method: {
      text: "public function ${name|run}() {\n    ${body};\n}",
      kind: "method",
      stmt: true,
    },
    try: {
      text: "try {\n    ${body};\n} catch (Exception $e) {\n    ${handler};\n}",
      kind: "try",
      stmt: true,
    },
    return: { text: "return ${value};", kind: "return", stmt: true },
    "page text": { text: "?><p>text</p><?php", kind: "html", stmt: true },
    array: { text: "[${item}]", kind: "array" },
    pair: { text: '"${key|name}" => ${value}', kind: "pair" },
    new: { text: "new ${name|Player}()", kind: "new" },
    member: { text: "$${object|this}->${name|score}", kind: "member" },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export const phpParser = parser;
export const php = lezerLanguage(parser as never, phpTable);
