// Python blocks from @lezer/python. Raw trees: spec/lezer.test.ts "raw trees".
import { parser } from "@lezer/python";
import type { SyntaxNode } from "@lezer/common";
import pythonCss from "./python.css";
import {
  DEFAULT_BLANK,
  leaf,
  list,
  one,
  rows,
  lezerLanguage,
  BlockRow,
  BlockTable,
  lineSeparator,
  statementsCss,
  between,
  snapCss,
} from "@bootstrapworld/cm6-blocks";
import { emptyChange } from "./empty";

/** `*args`, `**options`: the sign and what it goes with */
const starred = (sign: string, word: string): BlockRow => ({
  kind: "spread",
  label: `${word} value`,
  describe: `${word} \${value}`,
  keyword: sign,
  slots: [one("value", "*")],
});

/** the `[T: int]` after the name of a definition */
const typeParams = { ...list("types", ["TypeParamList"]), required: true };

/** a `def`; `returns`: with what it returns (`-> int`); `generic`: with type parameters (`[T]`) */
const definition = (returns = false, generic = false): BlockRow => ({
  kind: "function",
  label: "function",
  describe: `function \${name} with \${params.length|parameter|parameters}${returns ? ", returns ${returns}" : ""}`,
  keyword: "def",
  modifiers: ["async"],
  shows: ["/", "*"],
  slots: [
    one("name", ["#0"]),
    ...(generic ? [typeParams] : []),
    list("params", ["ParamList"]),
    ...(returns ? [{ ...list("returns", ["TypeDef"]), before: " -> " }] : []),
    one("body", ["Body"]),
  ],
});

const classRow = (generic = false): BlockRow => ({
  kind: "class",
  label: "class",
  describe: "class ${name}",
  keyword: "class",
  slots: [
    one("name", ["#0"]),
    ...(generic ? [typeParams] : []),
    { ...list("bases", ["ArgList"]), first: between("(", ")") },
    one("body", ["Body"]),
  ],
});

/** `type A = int` */
const typeRow = (generic = false): BlockRow => ({
  kind: "assign",
  label: "type definition",
  describe: "type ${name} is ${value}",
  keyword: "type",
  slots: [
    one("name", ["#0"]),
    ...(generic ? [typeParams] : []),
    { name: "value", kind: "one", take: "*", before: " = " },
  ],
});

/** the `else` of a loop, for the row of one that has it (`Else`: see `kindOf`) */
const loopElse: Pick<BlockRow, "groups"> = {
  groups: { slot: "rest", row: "Branch", tokens: ["else"] },
};
const withElse = (row: BlockRow): BlockRow => ({
  ...row,
  ...loopElse,
  describe: `${row.describe}, \${rest.describe}`,
  slots: [...row.slots!, list("rest", [])],
});
/** a row whose one value is several with commas between them (`return a, b`), for the statement that has them (`Many`: see `kindOf`) */
const withMany = (row: BlockRow, name: string): BlockRow => ({
  ...row,
  slots: row.slots!.map((s) =>
    s.name === name ? { ...s, kind: "list", required: true } : s
  ),
});

const forRow: BlockRow = {
  kind: "for",
  label: "for-in loop",
  describe: "for each ${var} in ${iterable}: ${body.describe}",
  keyword: "for",
  modifiers: ["async"],
  slots: [
    { ...list("var", ["@before:in"]), required: true },
    { ...one("iterable", ["@after:in"]), before: " in " },
    one("body", ["Body"]),
  ],
};
const whileRow: BlockRow = {
  kind: "while",
  label: "while",
  describe: "while ${test}",
  keyword: "while",
  slots: [one("test", ["#0"]), one("body", ["Body"])],
};
const returnRow: BlockRow = {
  kind: "return",
  label: "return",
  describe: "return ${value}",
  keyword: "return",
  slots: [{ name: "value", kind: "one", take: "*" }],
};
const updateRow: BlockRow = {
  kind: "assign",
  label: "update",
  describe: "${target} ${op} ${value}",
  slots: [
    one("target", ["#0"]),
    one("op", ["UpdateOp"]),
    { name: "value", kind: "one", take: "*" },
  ],
};

/** a pattern of a `case`: edited as text */
const pattern = leaf("literal", "pattern", "symbol");
/** a clause of a `match`; `guarded`: with a condition (`case x if y`) */
const clause = (guarded = false): BlockRow => ({
  kind: "branch",
  label: "case",
  describe: `case \${pattern.and}${guarded ? " if ${guard}" : ""}: \${body.describe}`,
  keyword: "case",
  slots: [
    { ...list("pattern", "*"), required: true },
    ...(guarded ? [{ ...one("guard", ["Guard"]), before: " if " }] : []),
    one("body", ["Body"]),
  ],
});

/** the row of a node whose name does not say it */
// eslint-disable-next-line complexity -- flat: one case per node type
function kindOf(n: SyntaxNode): string | undefined {
  const parent = n.parent?.name ?? "";
  const has = (child: string): boolean => !!n.getChild(child);
  switch (n.name) {
    case "and":
    case "or":
    case "in":
    case "is":
    case "not":
      return /^(Binary|Unary)Expression$/.test(parent) ? "KwOp" : undefined;
    case "else":
    case "elif":
    case "except":
    case "finally":
    case "as":
      return "Kw";
    case "if":
      return parent === "ConditionalExpression" ? "Kw" : undefined;
    case ":":
      return parent === "MemberExpression" ? "SliceColon" : undefined;
    case "ImportStatement":
      return n.firstChild?.name === "from" ? "FromImport" : undefined;
    case "MemberExpression":
      if (!has("[")) return undefined;
      return has(":") || has(",") ? "Slice" : "Index";
    case "YieldStatement":
    case "YieldExpression":
      return has("from") ? "YieldFrom" : "YieldStatement";
    case "AssignStatement":
      if (has("TypeDef"))
        return has("AssignOp") ? "TypedAssignment" : "Declaration";
      return n.getChildren("AssignOp").length > 1
        ? "ChainedAssignment"
        : undefined;
    case "FunctionDefinition":
      return (
        (has("TypeParamList") ? "Generic" : "") +
        (has("TypeDef") ? "TypedFunction" : "FunctionDefinition")
      );
    case "ClassDefinition":
    case "TypeDefinition":
      return has("TypeParamList") ? `Generic${n.name}` : undefined;
    case "TypeParam":
      return has("TypeDef") ? undefined : "no row"; // (`T` alone, `*T`: the name is the block)
    case "ReturnStatement":
    case "UpdateStatement":
      return has(",") ? `${n.name}Many` : undefined;
    case "ForStatement": {
      const many = n.getChildren("in", null, ",").length > 0;
      return `ForStatement${many ? "Many" : ""}${has("else") ? "Else" : ""}`;
    }
    case "WhileStatement":
      return has("else") ? "WhileStatementElse" : undefined;
    case "MatchClause":
      return has("Guard") ? "GuardedClause" : undefined;
    case "Decorator":
      return has("ArgList") ? "DecoratorCall" : undefined;
    default:
      return undefined;
  }
}

const comprehension = (label: string): BlockRow => ({
  kind: "comprehension",
  label,
  shows: [":"],
  describe: `${label} with \${parts.length|part|parts}`,
  slots: [
    {
      ...list("parts", "*"),
      required: true,
      // (each part has its place, but for a condition, which goes with its `if`)
      needed: ({ text, node }) => {
        const test = /\s+if\s+$/.exec(text.slice(0, node.from));
        return test
          ? { from: test.index, to: node.to, insert: "" }
          : DEFAULT_BLANK;
      },
    },
  ],
});

export const pythonTable: BlockTable = {
  lang: "python",
  syntax: {
    pairs: { quotes: "'\"" },
    tripleQuotes: true,
    stringPrefix: /[rbfuRBFU]/,
  },
  css: statementsCss + snapCss("python") + pythonCss,
  nodes: {
    Number: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    VariableName: { ...leaf("literal", "name"), dataType: "symbol" },
    PropertyName: leaf("literal", "property"),
    Ellipsis: { ...leaf("literal", "hole"), dataType: "symbol" },
    Boolean: { ...leaf("literal", "boolean"), dataType: "boolean" },
    None: { ...leaf("literal", "none"), dataType: "other" },
    ArithOp: leaf("operator", "operator"),
    BitOp: leaf("operator", "operator"),
    CompareOp: leaf("operator", "operator"),
    UpdateOp: { ...leaf("operator", "operator"), blank: "=" },
    KwOp: leaf("operator", "operator"),
    BinaryExpression: {
      kind: "binary",
      label: "operation",
      describe: "${left} ${rest.spaced}",
      slots: [one("left", ["#0"]), { ...list("rest", "*"), operands: true }],
    },
    UnaryExpression: {
      kind: "unary",
      label: "unary operation",
      describe: "${op} ${value}",
      slots: [
        { ...one("op", ["KwOp", "ArithOp", "BitOp"]), blank: "" },
        one("value", ["#1"]),
      ],
    },
    AssignStatement: {
      kind: "assign",
      label: "assignment",
      describe: "set ${target} to ${value}",
      slots: [
        { ...list("target", ["@before:AssignOp"]), required: true },
        { ...list("value", ["@after:AssignOp"]), before: " = " },
      ],
    },
    // `x = y = 5`, an AssignStatement to the grammar (see `kindOf`)
    ChainedAssignment: {
      kind: "assign",
      label: "assignment",
      describe: "set ${targets.and} to ${value}",
      slots: [
        { ...list("targets", []), sep: " = ", required: true },
        { ...list("value", "*"), before: " = " },
      ],
      groups: {
        slot: "targets",
        row: "TargetGroup",
        sep: "AssignOp",
        keep: "last",
        bare: true,
      },
    },
    // (the `a, b` of `a, b = c = 1, 2`)
    TargetGroup: {
      kind: "group",
      label: "targets",
      describe: "${items.and}",
      slots: [{ ...list("items", "*"), required: true }],
    },
    // `x: int = 5` and `x: int` are AssignStatements to the grammar (see `kindOf`): a plain `x = 5` has no empty place for a type in it
    TypedAssignment: {
      kind: "assign",
      label: "assignment",
      describe: "set ${target}, of type ${annotation}, to ${value}",
      slots: [
        { ...list("target", ["@before:TypeDef"]), required: true },
        { ...list("annotation", ["TypeDef"]), before: ": " },
        { ...list("value", ["@after:AssignOp"]), before: " = " },
      ],
    },
    Declaration: {
      kind: "declare",
      label: "declaration",
      describe: "declare ${target}, of type ${annotation}",
      slots: [
        { ...list("target", ["@before:TypeDef"]), required: true },
        { ...list("annotation", ["TypeDef"]), before: ": " },
      ],
    },
    UpdateStatement: updateRow,
    UpdateStatementMany: withMany(updateRow, "value"),
    DefaultParam: {
      kind: "assign",
      label: "default parameter",
      describe: "${name}[?annotation:, of type ${annotation},] equals ${value}",
      slots: [
        one("name", ["PairName"]),
        { ...list("annotation", ["PairType"]), before: ": " },
        { ...list("value", ["PairValue"]), before: "=" },
      ],
    },
    // (the `c=1` of `f(a, c=1)`)
    KeywordArgument: {
      kind: "assign",
      label: "keyword argument",
      describe: "${name} equals ${value}",
      slots: [
        one("name", ["PairName"]),
        { ...list("value", ["PairValue"]), before: "=" },
      ],
    },
    TypeParam: {
      kind: "parameter",
      label: "type parameter",
      describe: "type parameter ${name}, a ${annotation}",
      slots: [
        { name: "name", kind: "one", take: "*" },
        { ...list("annotation", ["TypeDef"]), before: ": " },
      ],
    },
    TypeDefinition: typeRow(),
    GenericTypeDefinition: typeRow(true),
    TypedParam: {
      kind: "parameter",
      label: "parameter",
      describe: "parameter ${name}, of type ${annotation}",
      slots: [
        one("name", ["PairName"]),
        { ...list("annotation", ["PairType"]), before: ": " },
      ],
    },
    Starred: starred("*", "star"),
    DoubleStarred: starred("**", "double star"),
    PassStatement: leaf("statement", "pass"),
    BreakStatement: leaf("statement", "break"),
    ContinueStatement: leaf("statement", "continue"),
    Comment: { ...leaf("comment", "comment"), topLevelOnly: true },
    ClassDefinition: classRow(),
    GenericClassDefinition: classRow(true),
    LambdaExpression: {
      kind: "lambda",
      label: "lambda",
      describe:
        "lambda with ${params.length|parameter|parameters}: ${body.describe}",
      keyword: "lambda",
      shows: ["/", "*"],
      slots: [
        list("params", ["ParamList"]),
        { ...one("body", "*"), before: ": " },
      ],
    },
    MemberExpression: {
      kind: "member",
      label: "member",
      describe: "${property} of ${object}",
      slots: [
        one("object", ["#0"]),
        { ...one("property", ["PropertyName"]), before: "." },
      ],
    },
    Index: {
      kind: "index",
      label: "index",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), one("index", ["#1"])],
    },
    // `a[1:2]`, `a[i, j]`: any number of parts, and a slice's colons are blocks too (without them `a[1:]` and `a[:1]` look alike)
    Slice: {
      kind: "index",
      label: "slice",
      describe: "${object} at ${index.colons| colon |}",
      slots: [
        one("object", ["#0"]),
        { ...list("index", "*"), tight: ":", required: true },
      ],
    },
    SliceColon: leaf("operator", "colon"),
    ReturnStatement: returnRow,
    ReturnStatementMany: withMany(returnRow, "value"),
    // (as with an assignment: a `def` with no return type has no empty place for one in it)
    FunctionDefinition: definition(),
    TypedFunction: definition(true),
    GenericFunctionDefinition: definition(false, true),
    GenericTypedFunction: definition(true, true),
    IfStatement: {
      kind: "if",
      label: "if",
      describe: "if ${test}",
      keyword: "if",
      slots: [one("test", ["#0"]), one("then", ["Body#0"]), list("rest", "*")],
      groups: { slot: "rest", row: "Branch", tokens: ["elif", "else"] },
    },
    Branch: {
      kind: "branch",
      label: "branch",
      describe: "${keyword} ${head.spaced}",
      slots: [list("head", "*"), one("body", ["Body"])],
    },
    Entry: {
      kind: "entry",
      label: "entry",
      describe: "${key} to ${value}",
      slots: [one("key", ["#0"]), { ...one("value", ["#1"]), before: ": " }],
    },
    WhileStatement: whileRow,
    WhileStatementElse: withElse(whileRow),
    ForStatement: forRow,
    ForStatementElse: withElse(forRow),
    ForStatementMany: withMany(forRow, "iterable"),
    ForStatementManyElse: withElse(withMany(forRow, "iterable")),
    MatchStatement: {
      kind: "match",
      label: "match",
      describe: "match ${subject}: ${rest.length|case|cases}",
      keyword: "match",
      slots: [
        one("subject", ["#0"]),
        {
          ...list("rest", ["MatchClause"]),
          required: true,
          blank: "case ___: ___",
        },
      ],
    },
    MatchClause: clause(),
    GuardedClause: clause(true),
    ...rows(
      [
        "LiteralPattern",
        "CapturePattern",
        "OrPattern",
        "AsPattern",
        "SequencePattern",
        "MappingPattern",
        "ClassPattern",
        "AttributePattern",
        "StarPattern",
      ],
      pattern
    ),
    TryStatement: {
      kind: "try",
      label: "try",
      describe: "try: ${body.describe}[?rest:, ${rest.length|clause|clauses}]",
      keyword: "try",
      slots: [
        one("body", ["Body#0"]),
        { ...list("rest", "*"), required: true, blank: "except: ___" },
      ],
      groups: {
        slot: "rest",
        row: "Branch",
        tokens: ["except", "finally", "else"],
      },
    },
    RaiseStatement: {
      kind: "raise",
      label: "raise",
      describe: "raise[?value: ${value.joined| from |}]",
      keyword: "raise",
      slots: [list("value", "*")],
    },
    WithStatement: {
      kind: "with",
      label: "with",
      describe: "with ${items.aliased}: ${body.describe}",
      keyword: "with",
      modifiers: ["async"],
      slots: [{ ...list("items", "*"), required: true }, one("body", ["Body"])],
    },
    DecoratedStatement: {
      kind: "decorated",
      label: "decorated definition",
      describe:
        "${definition.describe}, with ${decorators.length|decorator|decorators}",
      slots: [
        list("decorators", ["Decorator"]),
        {
          name: "definition",
          kind: "one",
          take: "*",
          blank: "def ___(): ___",
        },
      ],
    },
    Decorator: {
      kind: "decorator",
      label: "decorator",
      describe: "decorator ${value}",
      keyword: "@",
      shows: ["."],
      slots: [{ ...list("value", "*"), required: true }],
    },
    // (`@a.b(1)`: with what it is called with)
    DecoratorCall: {
      kind: "decorator",
      label: "decorator",
      describe: "decorator ${value} with ${args.length|argument|arguments}",
      keyword: "@",
      shows: ["."],
      slots: [
        { ...list("value", "*"), required: true },
        list("args", ["ArgList"]),
      ],
    },
    Kw: leaf("keyword", "keyword"),
    AssertStatement: {
      kind: "assert",
      label: "assert",
      describe: "assert ${value}",
      keyword: "assert",
      slots: [{ ...list("value", "*"), required: true }],
    },
    DeleteStatement: {
      kind: "delete",
      label: "delete",
      describe: "delete ${targets.and}",
      keyword: "del",
      slots: [{ ...list("targets", "*"), required: true }],
    },
    ScopeStatement: {
      kind: "scope",
      label: "scope declaration",
      describe: "${keyword} ${names.and}",
      keyword: "$first",
      slots: [{ ...list("names", "*"), required: true }],
    },
    ContinuedString: { ...leaf("literal", "string"), dataType: "string" },
    DictionaryExpression: {
      kind: "dict",
      label: "dictionary",
      describe: "dictionary with ${items.length|entry|entries}",
      slots: [list("items", "*")],
      groups: {
        slot: "items",
        row: "Entry",
        sep: ",",
        bare: ["DoubleStarred"],
      },
    },
    TupleExpression: {
      kind: "tuple",
      label: "tuple",
      describe: "tuple of ${items.length|item|items}",
      slots: [list("items", "*")],
    },
    SetExpression: {
      kind: "set",
      label: "set",
      describe: "set of ${elements.length|item|items}",
      slots: [list("elements", "*")],
    },
    SetComprehensionExpression: comprehension("set comprehension"),
    DictionaryComprehensionExpression: comprehension(
      "dictionary comprehension"
    ),
    ComprehensionExpression: comprehension("generator expression"),
    NamedExpression: {
      kind: "assign",
      label: "assignment expression",
      describe: "set ${name} to ${value}",
      slots: [
        one("name", ["#0"]),
        { ...one("value", ["@after:AssignOp"]), before: " := " },
      ],
    },
    AwaitExpression: {
      kind: "await",
      label: "await",
      describe: "await ${value}",
      keyword: "await",
      slots: [one("value", ["#0"])],
    },
    ArrayComprehensionExpression: comprehension("list comprehension"),
    ConditionalExpression: {
      kind: "conditional",
      label: "conditional",
      describe: "conditional: ${parts.spaced}",
      slots: [{ ...list("parts", "*"), required: true, operands: true }],
    },
    YieldStatement: {
      kind: "yield",
      label: "yield",
      describe: "yield[?value: ${value}]",
      keyword: "yield",
      slots: [{ ...list("value", "*"), required: true }],
    },
    YieldFrom: {
      kind: "yield",
      label: "yield from",
      describe: "yield from ${value}",
      keyword: "yield from",
      slots: [{ ...list("value", "*"), required: true }],
    },
    ImportStatement: {
      kind: "import",
      label: "import",
      describe: "import ${names}",
      keyword: "import",
      chunks: { delims: ["import", "as", ",", "(", ")"], row: "ImportName" },
      slots: [{ ...list("names", "*"), required: true }],
      groups: { slot: "names", row: "Alias", sep: "," },
    },
    FromImport: {
      kind: "import",
      label: "from-import",
      describe: "from ${module} import ${names.length|name|names}",
      keyword: "from",
      chunks: {
        delims: ["from", "import", "as", ",", "(", ")"],
        row: "ImportName",
      },
      slots: [
        one("module", ["@prev:from"]),
        { ...list("names", "*"), before: " import ", required: true },
      ],
      groups: { slot: "names", row: "Alias", sep: ",", own: ["from"] },
    },
    Alias: {
      kind: "alias",
      label: "name",
      describe: "${name}[?alias: as ${alias}]",
      slots: [
        one("name", ["#0"]),
        { ...list("alias", ["@prev:as"]), before: " as " },
      ],
    },
    ImportName: { ...leaf("literal", "name"), dataType: "symbol" },
    Body: {
      blank: ": ___",
      kind: "body",
      label: "body",
      describe: "${body.length|statement|statements}",
      slots: [{ ...list("body", "*"), required: true }],
    },
    ExpressionStatement: {
      kind: "statement",
      label: "statement",
      describe: "${expr.describe}",
      slots: [one("expr", ["#0"])],
    },
    CallExpression: {
      kind: "call",
      label: "call",
      describe: "call to ${func} with ${args.length|argument|arguments}",
      slots: [one("func", ["#0"]), list("args", ["ArgList"])],
    },
    FormatString: {
      kind: "template",
      label: "f-string",
      describe: "f-string with ${parts.length|part|parts}",
      slots: [{ name: "parts", kind: "list", take: "*", pieces: true }],
    },
    ArrayExpression: {
      kind: "array",
      label: "list",
      describe: "list of ${elements.length|item|items}",
      slots: [list("elements", "*")],
    },
  },
  signs: { "*": "Starred", "**": "DoubleStarred" },
  pairs: {
    ParamList: { op: "AssignOp", row: "DefaultParam", typed: "TypedParam" },
    ArgList: { op: "AssignOp", row: "KeywordArgument" },
  },
  lineComment: "#",
  lineContinues: true,
  separators: {
    args: ", ",
    elements: ", ",
    items: ", ",
    index: ", ",
    names: ", ",
    params: ", ",
    roots: "\n",
  },
  kindOf,
  separatorFor: (slot, text) => {
    const line = lineSeparator()(slot, text);
    if (line !== undefined) return line;
    // the branches of an if / try each start a line, at the indentation of the first
    return slot.name === "rest" && slot.nodes.length
      ? "\n" +
          text
            .slice(
              text.lastIndexOf("\n", slot.nodes[0].from - 1) + 1,
              slot.nodes[0].from
            )
            .replace(/\S.*$/, "")
      : undefined;
  },
  emptyChange,
  statementSlots: ["body", "roots"],
  templates: {
    variable: { text: "${name|x} = ${value}", kind: "assign", stmt: true },
    function: {
      text: "def ${name|func}(${param|x}):\n    ${body}",
      kind: "function",
      stmt: true,
    },
    call: { text: "${func}(${arg})", kind: "call" },
    "if-else": {
      text: "if ${test}:\n    ${then}\nelse:\n    ${else}",
      kind: "if",
      stmt: true,
    },
    while: { text: "while ${test}:\n    ${body}", kind: "while", stmt: true },
    for: {
      text: "for ${item|x} in ${items}:\n    ${body}",
      kind: "for",
      stmt: true,
    },
    return: { text: "return ${value}", kind: "return", stmt: true },
    import: { text: "import ${name|os}", kind: "import", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    list: { text: "[${a}, ${b}]", kind: "array" },
  },
};
export { parser as pythonParser };
export const python = lezerLanguage(parser as never, pythonTable);

export { pythonEs } from "./spanish";
