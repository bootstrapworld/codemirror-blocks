// Python blocks from @lezer/python. Raw trees: spec/lezer.test.ts "raw trees".
import { parser } from "@lezer/python";
import type { SyntaxNode } from "@lezer/common";
import pythonCss from "./python.css";
import {
  DEFAULT_BLANK,
  leaf,
  list,
  one,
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

/** a `def`; `returns`: with what it returns (`-> int`) */
const definition = (returns = false): BlockRow => ({
  kind: "function",
  label: "function",
  describe: `function \${name} with \${params.length|parameter|parameters}${returns ? ", returns ${returns}" : ""}`,
  keyword: "def",
  modifiers: ["async"],
  slots: [
    one("name", ["#0"]),
    list("params", ["ParamList"]),
    ...(returns ? [{ ...list("returns", ["TypeDef"]), before: " -> " }] : []),
    one("body", ["Body"]),
  ],
});

const comprehension = (label: string): BlockRow => ({
  kind: "comprehension",
  label,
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
        { ...one("op", ["KwOp", "ArithOp"]), blank: "" },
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
    UpdateStatement: {
      kind: "assign",
      label: "update",
      describe: "${target} ${op} ${value}",
      slots: [
        one("target", ["#0"]),
        one("op", ["UpdateOp"]),
        one("value", ["#2"]),
      ],
    },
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
    ClassDefinition: {
      kind: "class",
      label: "class",
      describe: "class ${name}",
      keyword: "class",
      slots: [
        one("name", ["#0"]),
        { ...list("bases", ["ArgList"]), first: between("(", ")") },
        one("body", ["Body"]),
      ],
    },
    LambdaExpression: {
      kind: "lambda",
      label: "lambda",
      describe:
        "lambda with ${params.length|parameter|parameters}: ${body.describe}",
      keyword: "lambda",
      slots: [list("params", ["ParamList"]), one("body", "*" as never)],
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
    ReturnStatement: {
      kind: "return",
      label: "return",
      describe: "return ${value}",
      keyword: "return",
      slots: [one("value", ["#0"])],
    },
    // (as with an assignment: a `def` with no return type has no empty place for one in it)
    FunctionDefinition: definition(),
    TypedFunction: definition(true),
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
    WhileStatement: {
      kind: "while",
      label: "while",
      describe: "while ${test}",
      keyword: "while",
      slots: [one("test", ["#0"]), one("body", ["Body"])],
    },
    ForStatement: {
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
    },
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
      slots: [{ ...list("value", "*"), required: true }],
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
  kindOf: (n: SyntaxNode) =>
    /^(and|or|in|is|not)$/.test(n.name) &&
    /^(Binary|Unary)Expression$/.test(n.parent?.name ?? "")
      ? "KwOp"
      : /^(else|elif|except|finally|as)$/.test(n.name) ||
          (n.name === "if" && n.parent?.name === "ConditionalExpression")
        ? "Kw"
        : n.name === "ImportStatement" && n.firstChild?.name === "from"
          ? "FromImport"
          : n.name === ":" && n.parent?.name === "MemberExpression"
            ? "SliceColon"
            : n.name === "MemberExpression" && n.getChild("[")
              ? n.getChild(":") || n.getChild(",")
                ? "Slice"
                : "Index"
              : n.name === "YieldStatement" && n.getChild("from")
                ? "YieldFrom"
                : n.name === "AssignStatement" && n.getChild("TypeDef")
                  ? n.getChild("AssignOp")
                    ? "TypedAssignment"
                    : "Declaration"
                  : n.name === "AssignStatement" &&
                      n.getChildren("AssignOp").length > 1
                    ? "ChainedAssignment"
                    : n.name === "FunctionDefinition" && n.getChild("TypeDef")
                      ? "TypedFunction"
                      : undefined,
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
