// JavaScript blocks from @lezer/javascript. Raw trees: spec/lezer.test.ts "raw trees".
import { parser } from "@lezer/javascript";
import type { SyntaxNode } from "@lezer/common";
import javascriptCss from "./javascript.css";
import {
  leaf,
  list,
  one,
  lezerLanguage,
  BlockRow,
  BlockTable,
  lineSeparator,
  statementsCss,
  afterElse,
  bareParameter,
  DEFAULT_BLANK,
} from "@bootstrapworld/cm6-blocks";
import { asiChanges } from "./asi";
const stmts = (kind: string, label: string): BlockRow => ({
  kind,
  label,
  slots: [list("body", "*")],
});

const generators: Record<string, string> = {
  FunctionDeclaration: "GeneratorDeclaration",
  FunctionExpression: "GeneratorExpression",
  MethodDeclaration: "GeneratorMethod",
  YieldExpression: "YieldStar",
};

export const javascriptTable: BlockTable = {
  lang: "javascript",
  syntax: {
    pairs: { quotes: "'\"`" },
    blockComment: ["/*", "*/"],
  },
  adjustChanges: asiChanges,
  css: statementsCss + javascriptCss,
  nodes: {
    Number: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    VariableName: { ...leaf("literal", "name"), dataType: "symbol" },
    VariableDefinition: { ...leaf("literal", "name"), dataType: "symbol" },
    PropertyName: leaf("literal", "property"),
    PropertyDefinition: leaf("literal", "property"),
    BooleanLiteral: { ...leaf("literal", "boolean"), dataType: "boolean" },
    this: { ...leaf("literal", "this"), dataType: "symbol" },
    null: leaf("literal", "null"),
    ArithOp: leaf("operator", "operator"),
    CompareOp: leaf("operator", "operator"),
    LogicOp: leaf("operator", "operator"),
    UpdateOp: leaf("operator", "operator"),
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
        { ...one("op", ["LogicOp", "ArithOp", "KwOp"]), blank: "" },
        one("value", ["#1"]),
      ],
    },
    AssignmentExpression: {
      kind: "assign",
      label: "assignment",
      describe: "set ${target} to ${value}",
      slots: [
        one("target", ["#0"]),
        { ...one("value", ["#1"]), before: " = " },
      ],
    },
    UpdateAssign: {
      kind: "assign",
      label: "update",
      describe: "${target} ${op} ${value}",
      slots: [
        one("target", ["#0"]),
        { ...one("op", ["UpdateOp"]), blank: "=" },
        one("value", ["#2"]),
      ],
    },
    VariableDeclaration: {
      kind: "declare",
      label: "declaration",
      describe: "declare ${name} as ${value}[?rest:, ${rest.describe}]",
      keyword: "$first",
      slots: [
        one("name", ["#0"]),
        { ...one("value", ["#1"]), before: " = " },
        { ...list("rest", []), before: ", ", sep: ", " },
      ],
      groups: { slot: "rest", row: "Declarator", sep: ",", keep: "first" },
    },
    // (the `y = 2` of `let x = 1, y = 2`)
    Declarator: {
      kind: "declarator",
      label: "variable",
      describe: "${name} as ${value}",
      slots: [one("name", ["#0"]), { ...one("value", ["#1"]), before: " = " }],
    },
    FunctionDeclaration: {
      kind: "function",
      label: "function",
      describe: "function ${name} with ${params.length|parameter|parameters}",
      keyword: "function",
      modifiers: ["async"],
      slots: [
        one("name", ["#0"]),
        { ...list("params", ["ParamList"]), whole: true },
        one("body", ["Block"]),
      ],
    },
    ReturnStatement: {
      kind: "return",
      label: "return",
      describe: "return ${value}",
      keyword: "return",
      slots: [one("value", ["#0"])],
    },
    IfStatement: {
      kind: "if",
      label: "if",
      describe: "if ${test}",
      keyword: "if",
      slots: [
        one("test", ["ParenthesizedExpression"]),
        one("then", ["#1"]),
        { ...list("else", ["#2"]), before: " else ", first: afterElse(";") },
      ],
    },
    WhileStatement: {
      kind: "while",
      label: "while",
      describe: "while ${test}",
      keyword: "while",
      slots: [
        one("test", ["ParenthesizedExpression"]),
        { name: "body", kind: "one", take: "*" },
      ],
    },
    ForOf: {
      kind: "for",
      label: "for-of loop",
      describe: "for each ${var} of ${iterable}: ${body.describe}",
      keyword: "for",
      slots: [
        one("var", ["#0"]),
        { ...one("iterable", ["#1"]), before: " of " },
        { name: "body", kind: "one", take: "*" },
      ],
    },
    ForStatement: {
      kind: "for",
      label: "for loop",
      describe: "for loop[?parts: over ${parts.header}]: ${body.describe}",
      keyword: "for",
      slots: [
        { ...list("parts", ["ForSpec"]), places: ";" },
        { name: "body", kind: "one", take: "*" },
      ],
    },
    ClassDeclaration: {
      kind: "class",
      label: "class",
      describe: "class ${name}",
      keyword: "class",
      slots: [
        one("name", ["VariableDefinition"]),
        { ...list("base", "*"), before: " extends " },
        one("body", ["ClassBody"]),
      ],
    },
    ClassBody: {
      ...stmts("classbody", "class body"),
      blank: "{ }",
      describe: "${body.length|member|members}",
    },
    MethodDeclaration: {
      kind: "method",
      label: "method",
      describe: "method ${name} with ${params.length|parameter|parameters}",
      modifiers: ["async", "static", "get", "set"],
      slots: [
        one("name", ["#0"]),
        { ...list("params", ["ParamList"]), whole: true },
        one("body", ["Block"]),
      ],
    },
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    ThrowStatement: {
      kind: "throw",
      label: "throw",
      describe: "throw ${value}",
      keyword: "throw",
      slots: [one("value", ["#0"])],
    },
    SwitchStatement: {
      kind: "switch",
      label: "switch",
      describe: "switch on ${test}",
      keyword: "switch",
      slots: [
        one("test", ["ParenthesizedExpression"]),
        one("body", ["SwitchBody"]),
      ],
    },
    SwitchBody: {
      ...stmts("switchbody", "cases"),
      blank: "{ }",
      describe: "${body.length|item|items}",
    },
    CaseLabel: {
      kind: "case",
      label: "case",
      describe: "case ${test}",
      keyword: "case",
      slots: [one("test", ["#0"])],
    },
    DefaultLabel: { ...leaf("case", "default"), leaf: true },
    ArrowFunction: {
      kind: "arrow",
      label: "arrow function",
      describe:
        "arrow function with ${params.length|parameter|parameters}: ${body.describe}",
      modifiers: ["async"],
      slots: [
        {
          ...list("params", ["ParamList", "VariableDefinition"]),
          whole: true,
          required: bareParameter("=>"),
        },
        { name: "body", kind: "one", take: "*", before: " => " },
      ],
    },
    FunctionExpression: {
      kind: "function",
      label: "function expression",
      describe:
        "function expression[?name: ${name}] with ${params.length|parameter|parameters}",
      keyword: "function",
      modifiers: ["async"],
      slots: [
        list("name", ["@before:ParamList"]),
        { ...list("params", ["ParamList"]), whole: true },
        one("body", ["Block"]),
      ],
    },
    ConditionalExpression: {
      kind: "conditional",
      label: "conditional",
      describe: "if ${test}, then ${then}, else ${else}",
      slots: [
        one("test", ["#0"]),
        { ...one("then", ["#2"]), before: " ? " },
        { ...one("else", ["#4"]), before: " : " },
      ],
    },
    NewExpression: {
      kind: "new",
      label: "new",
      describe: "new ${func} with ${args.length|argument|arguments}",
      keyword: "new",
      slots: [one("func", ["#0"]), list("args", ["ArgList"])],
    },
    AwaitExpression: {
      kind: "await",
      label: "await",
      describe: "await ${value}",
      keyword: "await",
      slots: [one("value", ["#0"])],
    },
    SequenceExpression: {
      kind: "sequence",
      label: "sequence",
      describe: "sequence of ${items.length|expression|expressions}",
      slots: [{ ...list("items", "*"), required: true }],
    },
    ObjectPattern: {
      kind: "pattern",
      label: "object pattern",
      describe: "object pattern: ${items.and}",
      slots: [list("items", "*")],
    },
    ArrayPattern: {
      kind: "pattern",
      label: "array pattern",
      describe: "array pattern: ${items.and}",
      slots: [{ ...list("items", "*"), whole: true }],
    },
    PatternProperty: {
      kind: "property",
      label: "pattern property",
      describe: "${key}[?value:: ${value}]",
      slots: [
        one("key", ["#0"]),
        {
          ...list("value", ["#1"]),
          before: ": ",
          // (`{ a: b }` leaves `{ a }`, and the value of `{ a = b }` has to be there)
          required: (text, from) =>
            text.slice(0, from).trimEnd().endsWith("=") && DEFAULT_BLANK,
        },
      ],
    },
    TryStatement: {
      kind: "try",
      label: "try",
      describe:
        "try: ${body.describe}[?handlers:, ${handlers.length|handler|handlers}]",
      keyword: "try",
      slots: [one("body", ["Block#0"]), list("handlers", "*")],
    },
    CatchClause: {
      kind: "catch",
      label: "catch",
      describe: "catch[?param: ${param}]: ${body.describe}",
      keyword: "catch",
      slots: [
        { ...list("param", ["VariableDefinition"]), required: true },
        one("body", ["Block"]),
      ],
    },
    FinallyClause: {
      kind: "finally",
      label: "finally",
      describe: "finally: ${body.describe}",
      keyword: "finally",
      slots: [one("body", ["Block"])],
    },
    DoStatement: {
      kind: "do",
      label: "do-while",
      describe: "do ${body.describe}, while ${test}",
      keyword: "do",
      slots: [
        one("body", ["Block"]),
        { ...one("test", ["ParenthesizedExpression"]), before: " while " },
      ],
    },
    ForIn: {
      kind: "for",
      label: "for-in loop",
      describe: "for each ${var} in ${object}: ${body.describe}",
      keyword: "for",
      slots: [
        one("var", ["#0"]),
        { ...one("object", ["#1"]), before: " in " },
        { name: "body", kind: "one", take: "*" },
      ],
    },
    RegExp: { ...leaf("literal", "regular expression"), dataType: "string" },
    LabeledStatement: {
      kind: "labeled",
      label: "labeled statement",
      describe: "label ${label}: ${body.describe}",
      slots: [
        one("label", ["Label"]),
        { name: "body", kind: "one", take: "*", before: ": " },
      ],
    },
    Label: leaf("literal", "label"),
    BreakStatement: leaf("jump", "break"),
    ContinueStatement: leaf("jump", "continue"),
    ClassExpression: {
      kind: "class",
      label: "class expression",
      describe: "class expression[?name: ${name}][?base:, extending ${base}]",
      keyword: "class",
      slots: [
        list("name", ["VariableDefinition"]),
        { ...list("base", "*"), before: " extends " },
        one("body", ["ClassBody"]),
      ],
    },
    PropertyDeclaration: {
      kind: "field",
      label: "field",
      describe: "field ${name}[?value:, set to ${value}]",
      modifiers: ["static"],
      slots: [
        one("name", ["PropertyDefinition"]),
        { ...list("value", ["#1"]), before: " = " },
      ],
    },
    KwOp: leaf("operator", "operator"),
    PrivatePropertyName: leaf("literal", "private property"),
    YieldExpression: {
      kind: "yield",
      label: "yield",
      describe: "yield[?value: ${value}]",
      keyword: "yield",
      slots: [list("value", "*")],
    },
    YieldStar: {
      kind: "yield",
      label: "yield all",
      describe: "yield all of ${value}",
      keyword: "yield*",
      slots: [{ ...list("value", ["#1"]), required: true }],
    },
    // (a generator's `*` is part of its keyword, not its name)
    GeneratorDeclaration: {
      kind: "function",
      label: "generator function",
      describe:
        "generator function ${name} with ${params.length|parameter|parameters}",
      keyword: "function*",
      modifiers: ["async"],
      slots: [
        one("name", ["VariableDefinition"]),
        { ...list("params", ["ParamList"]), whole: true },
        one("body", ["Block"]),
      ],
    },
    GeneratorExpression: {
      kind: "function",
      label: "generator expression",
      describe:
        "generator expression[?name: ${name}] with ${params.length|parameter|parameters}",
      keyword: "function*",
      modifiers: ["async"],
      slots: [
        list("name", ["VariableDefinition"]),
        { ...list("params", ["ParamList"]), whole: true },
        one("body", ["Block"]),
      ],
    },
    GeneratorMethod: {
      kind: "method",
      label: "generator method",
      describe:
        "generator method ${name} with ${params.length|parameter|parameters}",
      modifiers: ["async", "static", "Star"],
      slots: [
        one("name", ["#1"]),
        { ...list("params", ["ParamList"]), whole: true },
        one("body", ["Block"]),
      ],
    },
    PostfixExpression: {
      kind: "postfix",
      label: "postfix operation",
      describe: "${value}${op}",
      slots: [one("value", ["#0"]), { ...one("op", ["ArithOp"]), blank: "" }],
    },
    ExportDeclaration: {
      kind: "export",
      label: "export",
      describe: "export ${items.describe}",
      keyword: "export",
      slots: [{ ...list("items", "*"), required: true, blank: "{ }" }],
    },
    ExportDefault: {
      kind: "export",
      label: "default export",
      describe: "default export of ${items.describe}",
      keyword: "export default",
      slots: [{ ...list("items", "*"), required: true }],
    },
    ExportFrom: {
      kind: "export",
      label: "re-export",
      describe: "re-export ${items} from ${source}",
      keyword: "export",
      slots: [
        list("items", ["Star", "ExportGroup"]),
        { ...list("source", ["String"]), before: "from" },
      ],
    },
    ImportDeclaration: {
      kind: "import",
      label: "import",
      describe: "import from ${source}",
      keyword: "import",
      slots: [
        list("names", ["@before:ImportGroup"]),
        { ...list("star", ["Star"]), required: true, blank: "*" },
        {
          ...list("alias", ["@after:as"]),
          before: "as",
          first: false,
          required: true,
        },
        list("group", ["ImportGroup"]),
        {
          ...list("source", ["String"]),
          before: "from",
          required: true,
          blank: '""',
        },
      ],
    },
    ImportBare: {
      kind: "import",
      label: "import",
      describe: "import ${source}",
      keyword: "import",
      slots: [list("source", ["String"])],
    },
    ImportGroup: { ...leaf("literal", "imported names"), dataType: "other" },
    ExportGroup: { ...leaf("literal", "export list"), dataType: "other" },
    Star: { ...leaf("literal", "star"), dataType: "symbol" },
    Block: {
      ...stmts("block", "block"),
      blank: "{ }",
      describe: "${body.length|statement|statements}",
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
    MemberExpression: {
      kind: "member",
      label: "member",
      describe: "${property} of ${object}",
      slots: [
        one("object", ["#0"]),
        {
          ...one("property", ["PropertyName", "PrivatePropertyName"]),
          before: ".",
        },
      ],
    },
    Index: {
      kind: "index",
      label: "index",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), one("index", ["#1"])],
    },
    TemplateString: {
      kind: "template",
      label: "template string",
      describe: "template string with ${parts.length|part|parts}",
      slots: [{ name: "parts", kind: "list", take: "*", pieces: true }],
    },
    ArrayExpression: {
      kind: "array",
      label: "array",
      describe: "array of ${elements.length|item|items}",
      slots: [list("elements", "*")],
    },
    ObjectExpression: {
      kind: "object",
      label: "object",
      describe: "object with ${properties.length|property|properties}",
      slots: [list("properties", "*")],
    },
    Property: {
      kind: "property",
      label: "property",
      describe: "${key}: ${value}",
      slots: [one("key", ["#0"]), one("value", ["#1"])],
    },
    SpreadElement: {
      kind: "spread",
      label: "spread value",
      describe: "spread ${value}",
      keyword: "...",
      slots: [one("value", "*")],
    },
  },
  // (`f(...xs)`, `[...a]`, `function f(...rest)`: the grammar has the dots beside what they go with)
  signs: { Spread: "SpreadElement" },
  opaque: ["Hashbang"],
  lineComment: "//",
  separators: {
    args: ", ",
    params: ", ",
    items: ", ",
    elements: ", ",
    properties: ", ",
    roots: "\n",
    parts: "; ",
  },
  kindOf: (n: SyntaxNode) =>
    // (`{...o}`, `{...rest} = o`: no property with a key, but what the dots go with)
    /^(Pattern)?Property$/.test(n.name) && n.getChild("Spread")
      ? "no row"
      : n.name === "ForStatement" && n.getChild("ForOfSpec")
        ? "ForOf"
        : n.name === "ForStatement" && n.getChild("ForInSpec")
          ? "ForIn"
          : n.name === "AssignmentExpression" && n.getChild("UpdateOp")
            ? "UpdateAssign"
            : n.name === "MemberExpression" && n.getChild("[")
              ? "Index"
              : n.name === "ExportDeclaration" && n.getChild("from")
                ? "ExportFrom"
                : n.name === "ExportDeclaration" && n.getChild("default")
                  ? "ExportDefault"
                  : n.name === "ImportDeclaration" && !n.getChild("from")
                    ? "ImportBare"
                    : n.name === "Property" && n.getChild("ParamList")
                      ? n.getChild("Star")
                        ? "GeneratorMethod"
                        : "MethodDeclaration"
                      : /^(typeof|void|delete|instanceof|in)$/.test(n.name) &&
                          /^(Unary|Binary)Expression$/.test(
                            n.parent?.name ?? ""
                          )
                        ? "KwOp"
                        : n.getChild("Star")
                          ? generators[n.name]
                          : undefined,
  separatorFor: lineSeparator(" "),
  statementSlots: ["body", "roots"],
  statementSuffix: ";",
  templates: {
    variable: { text: "let ${name} = ${value};", kind: "declare", stmt: true },
    function: {
      text: "function ${name}(${param}) {\n  ${body}\n}",
      kind: "function",
      stmt: true,
    },
    call: { text: "${func}(${arg})", kind: "call" },
    "if-else": {
      text: "if (${test}) {\n  ${then}\n} else {\n  ${else}\n}",
      kind: "if",
      stmt: true,
    },
    while: {
      text: "while (${test}) {\n  ${body}\n}",
      kind: "while",
      stmt: true,
    },
    for: {
      text: "for (const ${item} of ${items}) {\n  ${body}\n}",
      kind: "for",
      stmt: true,
    },
    return: { text: "return ${value};", kind: "return", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    array: { text: "[${a}, ${b}]", kind: "array" },
  },
};
export { parser as javascriptParser };
export const javascript = lezerLanguage(parser as never, javascriptTable);

export { javascriptEs } from "./spanish";
export { asiChanges } from "./asi";
