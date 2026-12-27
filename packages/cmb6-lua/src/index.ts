// Lua (with Roblox's Luau additions) from a grammar of our own (lua.grammar). Raw trees: spec/constructs.test.ts.
import type { SyntaxNodeRef } from "@lezer/common";
import luaCss from "./lua.css";
import {
  leaf,
  rows,
  lezerLanguage,
  lineSeparator,
  statementsCss,
  snapCss,
  type BlockRow,
  type BlockTable,
  between,
} from "@bootstrapworld/cm6-blocks";
import { parser } from "./parser";
import { luaChanges } from "./changes";
import { emptyChange } from "./empty";
const list = (name: string, take: string[] | "*", before?: string) => ({
  name,
  kind: "list" as const,
  take,
  ...(before ? { before } : {}),
});
const one = (name: string, take: string[] | "*", before?: string) => ({
  name,
  kind: "one" as const,
  take,
  ...(before ? { before } : {}),
});

/** a run of statements, with the word that opens it */
const body = (label: string, keyword?: string): BlockRow => ({
  kind: "block",
  label,
  ...(keyword ? { keyword } : {}),
  describe: "${body.length|statement|statements}",
  slots: [list("body", "*")],
  blank: keyword ?? "",
});

/** the parts of a function after its name */
const funcSlots = [
  { ...list("generics", ["Generics"]), first: between("<", ">") },
  list("params", ["ParamList"]),
  list("ret", ["ReturnType"], ": "),
  one("body", ["Block"]),
];
const withParams = "with ${params.length|parameter|parameters}";

/** where a statement stands */
const BODIES = new Set([
  "Chunk",
  "Block",
  "ThenBlock",
  "ElseBlock",
  "DoBlock",
  "RepeatBlock",
]);
/** expressions that Lua reads as a statement or a target only by mistake */
const VALUES = new Set([
  "Identifier",
  "MemberExpression",
  "IndexExpression",
  "ParenthesizedExpression",
]);

/**
 * the grammar reads any prefix expression as a statement or as a target of `=`; these are the ones Lua does not allow (and a long
 * comment with no end)
 */
function damaged(ref: SyntaxNodeRef): boolean {
  const name = ref.name;
  if (name === "OpenComment") return true;
  const value = VALUES.has(name);
  if (!value && name !== "CallExpression" && name !== "MethodCall")
    return false;
  const node = ref.node;
  const parent = node.parent;
  if (!parent) return false;
  if (BODIES.has(parent.name)) return value;
  if (parent.name !== "Assignment" && parent.name !== "CompoundAssignment")
    return false;
  const sign = parent.getChild(
    parent.name === "Assignment" ? "=" : "CompoundOp"
  );
  if (!sign || node.from >= sign.from) return false;
  return !value || name === "ParenthesizedExpression";
}

export const luaTable: BlockTable = {
  lang: "lua",
  // (the stylesheet draws it at the foot of the block)
  quiet: ["end"],
  syntax: {
    pairs: { quotes: "\"'`" },
    blockComment: ["--[[", "]]"],
    commentLevel: "=",
    strings: "\"'`",
  },
  lineComment: "--",
  adjustChanges: luaChanges,
  damaged,
  explain: (text, from, to) =>
    /^[\w.[\]]+$/.test(text.slice(from, to).trim())
      ? "This is a value, not a statement: call it with ( ), or store it with local name = ..."
      : undefined,
  css: statementsCss + snapCss("lua") + luaCss,
  nodes: {
    Number: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    LongString: { ...leaf("literal", "long string"), dataType: "string" },
    InterpString: {
      ...leaf("literal", "interpolated string"),
      dataType: "string",
    },
    Boolean: { ...leaf("literal", "boolean"), dataType: "boolean" },
    Nil: { ...leaf("literal", "nil"), dataType: "other" },
    Identifier: { ...leaf("literal", "name"), dataType: "symbol" },
    DefName: { ...leaf("literal", "name"), dataType: "symbol" },
    FieldName: { ...leaf("literal", "field name"), dataType: "symbol" },
    FunctionName: { ...leaf("literal", "function name"), dataType: "symbol" },
    VarArgExpression: leaf("literal", "extra arguments"),
    VarArg: leaf("parameter", "extra parameters"),
    Type: leaf("type", "type"),
    TypePack: leaf("type", "type list"),
    Generics: leaf("type", "type parameters"),
    ...rows(
      ["ArithOp", "ConcatOp", "CompareOp", "LogicOp", "LengthOp", "CompoundOp"],
      leaf("operator", "operator")
    ),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    TailComment: { ...leaf("comment", "comment"), topLevelOnly: true },

    TypedName: {
      kind: "typed",
      label: "typed name",
      describe: "${name}, a ${type}",
      slots: [one("name", ["DefName"]), one("type", ["Type"], ": ")],
    },
    LocalDeclaration: {
      kind: "declare",
      label: "local variable",
      keyword: "local",
      describe: "local ${names}[?value:, set to ${value}]",
      slots: [
        { ...list("names", ["DefName", "TypedName"]), required: true },
        list("value", "*", " = "),
      ],
    },
    Assignment: {
      kind: "assign",
      label: "assignment",
      describe: "set ${targets} to ${value}",
      slots: [
        { ...list("targets", ["@before:="]), required: true },
        { ...list("value", "*", " = "), required: true },
      ],
    },
    CompoundAssignment: {
      kind: "assign",
      label: "update",
      describe: "${target} ${op} ${value}",
      slots: [
        one("target", ["#0"]),
        { ...one("op", ["CompoundOp"]), blank: "=" },
        one("value", ["#2"]),
      ],
    },

    FunctionDeclaration: {
      kind: "function",
      label: "function",
      keyword: "function",
      describe: `function \${name} ${withParams}`,
      slots: [one("name", ["FunctionName"]), ...funcSlots],
    },
    LocalFunction: {
      kind: "function",
      label: "local function",
      keyword: "function",
      modifiers: ["local"],
      describe: `local function \${name} ${withParams}`,
      slots: [one("name", ["#0"]), ...funcSlots],
    },
    FunctionExpression: {
      kind: "closure",
      label: "function value",
      keyword: "function",
      describe: `function ${withParams}`,
      slots: funcSlots,
    },
    Block: { ...body("body"), blank: "end" },

    IfStatement: {
      kind: "if",
      label: "if",
      keyword: "if",
      describe: "if ${test}[?else:, with an else]",
      slots: [
        one("test", "*"),
        one("then", ["ThenBlock"]),
        list("elifs", ["ElseifClause"]),
        list("else", ["ElseBlock"]),
      ],
    },
    ThenBlock: body("then", "then"),
    ElseifClause: {
      kind: "elseif",
      label: "else if",
      keyword: "elseif",
      describe: "else if ${test}",
      slots: [one("test", "*"), one("then", ["ThenBlock"])],
    },
    ElseBlock: body("else", "else"),
    WhileStatement: {
      kind: "while",
      label: "while loop",
      keyword: "while",
      describe: "while ${test}: ${body.describe}",
      slots: [one("test", "*"), one("body", ["DoBlock"])],
    },
    DoBlock: { ...body("loop body", "do"), blank: "do end" },
    DoStatement: {
      kind: "do",
      label: "do block",
      describe: "do: ${body.describe}",
      slots: [one("body", ["DoBlock"])],
    },
    RepeatStatement: {
      kind: "repeat",
      label: "repeat loop",
      describe: "repeat until ${test}",
      slots: [one("body", ["RepeatBlock"]), one("test", "*", " until ")],
    },
    RepeatBlock: body("repeated body", "repeat"),
    NumericFor: {
      kind: "for",
      label: "counting loop",
      keyword: "for",
      describe:
        "for ${var} from ${from} to ${to}[?step:, by ${step}]: ${body.describe}",
      slots: [
        one("var", ["#0"]),
        one("from", ["#1"], " = "),
        one("to", ["#2"], ", "),
        list("step", ["#3"], ", "),
        one("body", ["DoBlock"]),
      ],
    },
    GenericFor: {
      kind: "for",
      label: "for-in loop",
      keyword: "for",
      describe: "for ${names} in ${values}: ${body.describe}",
      slots: [
        { ...list("names", ["@before:in"]), required: true },
        one("body", ["DoBlock"]),
        { ...list("values", "*", " in "), required: true },
      ],
    },
    BreakStatement: leaf("jump", "break"),
    ContinueStatement: leaf("jump", "continue"),
    ReturnStatement: {
      kind: "return",
      label: "return",
      keyword: "return",
      describe: "return[?values: ${values}]",
      slots: [list("values", "*")],
    },
    TypeAlias: {
      kind: "type-definition",
      label: "type",
      keyword: "type",
      modifiers: ["export"],
      describe: "type ${name}: ${type}",
      slots: [
        one("name", ["DefName"]),
        { ...list("generics", ["Generics"]), first: between("<", ">") },
        one("type", ["Type"], " = "),
      ],
    },

    MemberExpression: {
      kind: "member",
      label: "property",
      describe: "${field} of ${object}",
      slots: [one("object", ["#0"]), one("field", ["#1"], ".")],
    },
    IndexExpression: {
      kind: "index",
      label: "index",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), one("index", ["#1"])],
    },
    CallExpression: {
      kind: "call",
      label: "call",
      describe: "call to ${func} with ${args.length|argument|arguments}",
      slots: [one("func", ["#0"]), list("args", "*")],
    },
    MethodCall: {
      kind: "call",
      label: "method call",
      describe:
        "call to ${method} of ${object} with ${args.length|argument|arguments}",
      slots: [
        one("object", ["#0"]),
        one("method", ["#1"], ":"),
        list("args", "*"),
      ],
    },
    ParenthesizedExpression: {
      kind: "paren",
      label: "parentheses",
      brackets: true,
      describe: "${value.describe} in parentheses",
      slots: [one("value", ["#0"])],
    },
    TableConstructor: {
      kind: "table",
      label: "table",
      describe: "table with ${fields.length|field|fields}",
      slots: [{ ...list("fields", "*"), alsoBetween: ";" }],
    },
    NamedField: {
      kind: "field-value",
      label: "named field",
      describe: "${key} set to ${value}",
      slots: [one("key", ["#0"]), one("value", ["#1"], " = ")],
    },
    KeyedField: {
      kind: "field-value",
      label: "keyed field",
      describe: "key ${key} set to ${value}",
      slots: [one("key", ["#0"]), one("value", ["#1"], " = ")],
    },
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
      slots: [{ ...one("op", ["#0"]), blank: "" }, one("value", ["#1"])],
    },
    CastExpression: {
      kind: "cast",
      label: "type cast",
      describe: "${value} as a ${type}",
      slots: [one("value", ["#0"]), one("type", ["Type"], " :: ")],
    },
    IfExpression: {
      kind: "if-value",
      label: "if value",
      keyword: "if",
      describe: "${then} if ${test}, else ${else}",
      slots: [
        one("test", ["#0"]),
        one("then", ["#1"], " then "),
        list("elifs", ["ElseifExpression"]),
        one("else", "*", " else "),
      ],
    },
    ElseifExpression: {
      kind: "elseif",
      label: "else-if value",
      keyword: "elseif",
      describe: "else if ${test}, ${then}",
      slots: [one("test", ["#0"]), one("then", ["#1"], " then ")],
    },
  },
  separators: {
    args: ", ",
    params: ", ",
    names: ", ",
    targets: ", ",
    value: ", ",
    values: ", ",
    fields: ", ",
    rest: " ",
    elifs: " ",
    else: " ",
    roots: "\n",
  },
  separatorFor: (slot, text) => {
    const line = lineSeparator(" ")(slot, text);
    if (line !== undefined) return line;
    // (clauses and fields that stand on lines of their own go on doing so)
    if (/^(elifs|fields)$/.test(slot.name) && slot.nodes.length) {
      const at = slot.nodes[0].from;
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      if (!before.trim())
        return (slot.name === "fields" ? ",\n" : "\n") + before;
    }
    return undefined;
  },
  emptyChange,
  statementSlots: ["body", "roots"],
  templates: {
    local: {
      text: "local ${name|score} = ${value|0}",
      kind: "declare",
      stmt: true,
    },
    assign: {
      text: "${target|score} = ${value|1}",
      kind: "assign",
      stmt: true,
    },
    print: { text: "print(${value})", kind: "call", stmt: true },
    if: {
      text: "if ${test} then\nend",
      kind: "if",
      stmt: true,
    },
    "if-else": {
      text: "if ${test} then\nelse\nend",
      kind: "if",
      stmt: true,
    },
    while: {
      text: "while ${test|true} do\nend",
      kind: "while",
      stmt: true,
    },
    for: {
      text: "for ${i|i} = 1, ${n|10} do\nend",
      kind: "for",
      stmt: true,
    },
    "for-in": {
      text: "for ${key|_}, ${item|item} in pairs(${items|items}) do\nend",
      kind: "for",
      stmt: true,
    },
    repeat: {
      text: "repeat\nuntil ${test}",
      kind: "repeat",
      stmt: true,
    },
    function: {
      text: "local function ${name|doIt}(${param|player})\nend",
      kind: "function",
      stmt: true,
    },
    return: { text: "return ${value}", kind: "return", stmt: true },
    wait: { text: "task.wait(${seconds|1})", kind: "call", stmt: true },
    service: {
      text: 'local ${name|Players} = game:GetService("${name|Players}")',
      kind: "declare",
      stmt: true,
    },
    event: {
      text: "${part|part}.Touched:Connect(function(${hit|hit})\nend)",
      kind: "call",
      stmt: true,
    },
    call: { text: "${func}(${arg})", kind: "call" },
    comparison: { text: "${left|score} == ${right|10}", kind: "binary" },
    table: { text: "{ ${item|1} }", kind: "table" },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export { parser as luaParser };
export const lua = lezerLanguage(parser as never, luaTable);

export { luaEs } from "./spanish";
