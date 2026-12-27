// Go blocks from the grammar of @lezer/go, with a few fixes (go.grammar). Raw trees: spec/constructs.test.ts.
import type { SyntaxNode } from "@lezer/common";
import goCss from "./go.css";
import { parser } from "./parser";
import {
  leaf,
  list,
  one,
  rows,
  lezerLanguage,
  BlockRow,
  BlockTable,
  lineSeparator,
  statementsCss,
  afterElse,
  afterSpace,
  between,
} from "@bootstrapworld/cm6-blocks";

// (a type is one block, read and edited as its text. Not `struct` and `interface`, which hold members)
const typeNodes = [
  "TypeName",
  "QualifiedType",
  "ParameterizedType",
  "PointerType",
  "SliceType",
  "ArrayType",
  "MapType",
  "ChannelType",
  "FunctionType",
  "ParenthesizedType",
  "UnderlyingType",
];

/** an `if` that does nothing but hand an error on: no `else`, and one `return` on one line (with no braces deeper than one) */
const errorCheck =
  /^if\s+(?:[^{};\n]*;\s*)?\w*[eE]rr\w*\s*!=\s*nil\s*\{\s*return\b(?:[^{}\n]|\{[^{}\n]*\})*\n?\s*\}$/;

const ifRow: BlockRow = {
  kind: "if",
  label: "if",
  keyword: "if",
  describe: "if[?init: ${init.describe}, then] ${test}[?else:, with an else]",
  slots: [
    { ...list("init", ["@before:;"]), after: ";" },
    one("test", "*"),
    one("then", ["Block#0"]),
    { ...list("else", ["@after:else"]), before: " else ", first: afterElse() },
  ],
};

/**
 * The type families (the colour of a pin in the stylesheet): a type block carries the family as its text's class (`blocks-literal-int`, ...).
 * The name of a type is one row per family (`TypeInt`, ...), picked by `kindOf` from its text, so that the stylesheet can tell `int` from
 * `string` without reading text; the other kinds of type have a family of their own by what they are (`*T`, `[]T`, `chan T`).
 */
export const typeFamilies: Record<string, string> = {
  TypeInt: "int",
  TypeFloat: "float",
  TypeString: "string",
  TypeBool: "bool",
  TypeError: "error",
  TypeUser: "user",
};
/** the family row (a key of `typeFamilies`) of the name of a type: `int` is `TypeInt`, `error` `TypeError`, `Server` `TypeUser` */
function typeFamily(text: string): string {
  if (/^(?:u?int(?:8|16|32|64)?|uintptr|byte|rune)$/.test(text))
    return "TypeInt";
  if (/^(?:float(?:32|64)|complex(?:64|128))$/.test(text)) return "TypeFloat";
  if (text === "string") return "TypeString";
  if (text === "bool") return "TypeBool";
  if (/(?:^|\.)[Ee]rror$/.test(text)) return "TypeError";
  return "TypeUser";
}
const familyOfType: Record<string, string> = {
  PointerType: "ref",
  SliceType: "collection",
  ArrayType: "collection",
  MapType: "collection",
  ChannelType: "chan",
  FunctionType: "func",
};
const typeTakes = [...typeNodes, ...Object.keys(typeFamilies)];

/** a keyword and the one thing it is said of: `go f()`, `defer f()` */
const keyworded = (
  keyword: string,
  kind: string,
  describe: string
): BlockRow => ({
  kind,
  label: keyword,
  keyword,
  describe,
  slots: [one("value", ["#0"])],
});

/** `a`, `b int`, `c = 1`: the names, the type and the values of a variable or constant (all that is not a name or a type is a value) */
const spec = (kind: string, label: string, keyword?: string): BlockRow => ({
  kind,
  label,
  keyword,
  describe: `${label} \${names}[?type:, a \${type}][?value:, set to \${value}]`,
  slots: [
    { ...list("names", ["DefName"]), required: true },
    list("type", [...typeTakes, "StructType", "InterfaceType"]),
    { ...list("value", "*"), before: " = " },
  ],
});

/** `var ( ... )` and its like: the declarations in parentheses */
const group = (keyword: string, label: string): BlockRow => ({
  kind: "declaration-group",
  label,
  keyword,
  describe: `${label}: \${specs.length|declaration|declarations}`,
  slots: [list("specs", "*")],
});

/** (`[T any]`: a name alone is the size of an array to Go) */
const typeParameters = {
  ...list("generics", ["TypeParams"]),
  first: (snippet: string) =>
    between("[", "]")(/^\w+$/.test(snippet) ? `${snippet} any` : snippet),
};

/** the parameters and the result of a function */
const signature = [
  list("params", ["Parameter"]),
  { ...list("ret", ["Results", ...typeTakes]), before: " " },
];

const jump = (
  keyword: string,
  label = keyword,
  required = false
): BlockRow => ({
  kind: "jump",
  label,
  keyword,
  describe: `${label}[?label: \${label}]`,
  slots: [{ ...list("label", "*"), first: afterSpace, required }],
});

const body = (
  kind: string,
  label: string,
  singular: string,
  plural: string
) => ({
  kind,
  label,
  describe: `\${body.length|${singular}|${plural}}`,
  slots: [list("body", "*")],
  blank: "{ }",
});

/** the cases of a `switch` or `select`, and their statements beside them: a statement cannot come before the first case */
const cases: BlockRow = {
  ...body("switchbody", "cases", "item", "items"),
  slots: [
    {
      ...list("body", "*"),
      needed: ({ node, prev, next }) =>
        node.kind === "case" && !prev && next && next.kind !== "case"
          ? "case ___:"
          : undefined,
    },
  ],
};

const members = (
  name: string,
  label: string,
  singular: string,
  plural: string
): BlockRow => ({
  kind: "item-list",
  label,
  describe: `\${${name}.length|${singular}|${plural}}`,
  slots: [list(name, "*")],
  blank: "{ }",
});

const sliceRow = (parts: string[], describe: string): BlockRow => ({
  kind: "index",
  label: "slice",
  describe,
  slots: [one("object", ["#0"]), ...parts.map((p, i) => one(p, [`#${i + 1}`]))],
});

/** where in `text` (the source of `slot`'s owner, which starts at `from`) the empty parameter list of a function is */
function emptyParameters(text: string, from: number): number {
  const m = /\(\s*\)/.exec(text.slice(from));
  return m ? from + m.index + m[0].length - 1 : -1;
}

const hasChild = (n: SyntaxNode, name: string): boolean => !!n.getChild(name);

export const goTable: BlockTable = {
  lang: "go",
  syntax: {
    pairs: { quotes: "\"'`" },
    blockComment: ["/*", "*/"],
  },
  css: statementsCss + goCss,
  nodes: {
    Number: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    Rune: { ...leaf("literal", "character"), dataType: "character" },
    Bool: { ...leaf("literal", "boolean"), dataType: "boolean" },
    Nil: { ...leaf("literal", "nil"), dataType: "other" },
    VariableName: { ...leaf("literal", "name"), dataType: "symbol" },
    // (`make` or `new` before a type: no name but these can be there, so they stay)
    MakeName: {
      ...leaf("literal", "name"),
      dataType: "symbol",
      blank: (own) => own,
    },
    DefName: { ...leaf("literal", "name"), dataType: "symbol" },
    FieldName: { ...leaf("literal", "field name"), dataType: "symbol" },
    LabelName: leaf("literal", "label name"),
    ...rows(typeNodes, leaf("type", "type")),
    ...Object.fromEntries(
      Object.entries(typeFamilies).map(([k, family]) => [
        k,
        { ...leaf("type", "type"), dataType: family },
      ])
    ),
    ...Object.fromEntries(
      Object.entries(familyOfType).map(([k, family]) => [
        k,
        { ...leaf("type", "type"), dataType: family },
      ])
    ),
    TypeParams: leaf("type", "type parameters"),
    TypeArgs: leaf("type", "type arguments"),
    ArithOp: leaf("operator", "operator"),
    CompareOp: leaf("operator", "operator"),
    LogicOp: leaf("operator", "operator"),
    BitOp: leaf("operator", "operator"),
    DerefOp: leaf("operator", "operator"),
    UpdateOp: { ...leaf("operator", "operator"), blank: "=" },
    IncDecOp: leaf("operator", "operator"),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },

    PackageClause: {
      kind: "import",
      label: "package",
      keyword: "package",
      describe: "package ${name}",
      slots: [one("name", ["DefName"])],
    },
    ImportDecl: {
      kind: "import",
      label: "import",
      keyword: "import",
      describe: "import ${spec.describe}",
      slots: [{ ...one("spec", ["#0"]), blank: '""' }],
    },
    ImportGroup: group("import", "imports"),
    ImportSpec: {
      kind: "import-spec",
      label: "imported package",
      describe: "${path}[?alias: as ${alias}]",
      slots: [
        list("alias", ["DefName"]),
        { ...one("path", ["String"]), blank: '""' },
      ],
    },
    DotImport: leaf("import-spec", "dot import"),

    Block: body("block", "block", "statement", "statements"),
    VarDecl: spec("declare", "variable", "var"),
    VarSpec: spec("declare", "variable"),
    VarGroup: group("var", "variables"),
    ConstDecl: spec("const", "constant", "const"),
    ConstSpec: spec("const", "constant"),
    ConstGroup: group("const", "constants"),
    ShortVarDecl: {
      kind: "declare",
      label: "short variable declaration",
      describe: "new ${names}, set to ${value}",
      slots: [
        { ...list("names", ["DefName"]), required: true },
        { ...list("value", "*"), before: " := ", required: true },
      ],
    },
    TypeDecl: {
      kind: "type-definition",
      label: "type",
      keyword: "type",
      describe: "type ${name}: ${type.describe}",
      slots: [one("name", ["DefName"]), typeParameters, one("type", "*")],
    },
    TypeSpec: {
      kind: "type-definition",
      label: "type",
      // (`type ( A = B )`: an alias)
      shows: ["="],
      describe: "type ${name}: ${type.describe}",
      slots: [one("name", ["DefName"]), typeParameters, one("type", "*")],
    },
    TypeAlias: {
      kind: "type-definition",
      label: "type alias",
      keyword: "type",
      describe: "type alias ${name}, for ${type}",
      slots: [one("name", ["DefName"]), { ...one("type", "*"), before: " = " }],
    },
    TypeGroup: group("type", "types"),

    StructType: {
      kind: "struct-type",
      label: "struct",
      keyword: "struct",
      describe: "struct with ${body.describe}",
      slots: [one("body", ["StructBody"])],
    },
    StructBody: members("fields", "fields", "field", "fields"),
    FieldDecl: {
      kind: "field",
      label: "field",
      describe:
        "field[?names: ${names},] of type ${type}[?tag:, tagged ${tag}]",
      slots: [
        list("names", ["FieldName"]),
        list("tag", ["String"]),
        one("type", "*"),
      ],
    },
    EmbeddedPointer: {
      kind: "field",
      label: "embedded pointer",
      describe: "embedded pointer to ${type}[?tag:, tagged ${tag}]",
      shows: ["*"],
      slots: [list("tag", ["String"]), one("type", "*")],
    },
    InterfaceType: {
      kind: "struct-type",
      label: "interface",
      keyword: "interface",
      describe: "interface with ${body.describe}",
      slots: [one("body", ["InterfaceBody"])],
    },
    InterfaceBody: members("members", "members", "member", "members"),
    MethodElem: {
      kind: "method",
      label: "method signature",
      describe:
        "method ${name} with ${params.length|parameter|parameters}[?ret:, returning ${ret}]",
      slots: [one("name", ["FieldName"]), ...signature],
    },
    TypeElem: {
      kind: "type-set",
      label: "type set",
      describe: "one of ${types}",
      slots: [
        {
          ...list("types", [...typeTakes, "StructType", "InterfaceType"]),
          sep: " | ",
          required: true,
        },
      ],
    },

    FunctionDecl: {
      kind: "function",
      label: "function",
      keyword: "func",
      describe:
        "function ${name} with ${params.length|parameter|parameters}[?ret:, returning ${ret}]",
      slots: [
        one("name", ["DefName"]),
        typeParameters,
        ...signature,
        list("body", ["Block"]),
      ],
    },
    MethodDecl: {
      kind: "method",
      label: "method",
      keyword: "func",
      describe:
        "method ${name} on ${receiver} with ${params.length|parameter|parameters}[?ret:, returning ${ret}]",
      slots: [
        one("receiver", ["Receiver"]),
        one("name", ["FieldName"]),
        typeParameters,
        ...signature,
        list("body", ["Block"]),
      ],
    },
    FunctionLiteral: {
      kind: "closure",
      label: "function literal",
      keyword: "func",
      describe:
        "function literal with ${params.length|parameter|parameters}[?ret:, returning ${ret}]",
      slots: [...signature, one("body", ["Block"])],
    },
    Receiver: {
      kind: "receiver",
      label: "receiver",
      describe: "receiver ${params}",
      blank: "(___)",
      slots: [list("params", "*")],
    },
    Results: {
      kind: "results",
      label: "results",
      describe: "${params.length|result|results}",
      slots: [list("params", "*")],
    },
    Parameter: {
      kind: "parameter",
      label: "parameter",
      describe: "parameter[?names: ${names},] of type ${type}",
      slots: [list("names", ["DefName"]), one("type", "*")],
    },
    VariadicParameter: {
      kind: "parameter",
      label: "variadic parameter",
      describe: "variadic parameter[?names: ${names},] of type ${type}",
      slots: [
        list("names", ["DefName"]),
        { ...one("type", "*"), before: "..." },
      ],
    },

    Assignment: {
      kind: "assign",
      label: "assignment",
      describe: "set ${targets} to ${value}",
      slots: [
        { ...list("targets", ["@before:="]), required: true },
        { ...list("value", "*"), before: " = " },
      ],
    },
    UpdateAssignment: {
      kind: "assign",
      label: "update",
      describe: "${target} ${op} ${value}",
      slots: [
        one("target", ["#0"]),
        one("op", ["UpdateOp"]),
        one("value", ["#2"]),
      ],
    },
    IncDecStatement: {
      kind: "assign",
      label: "increment or decrement",
      describe: "${target} ${op}",
      slots: [
        one("target", ["#0"]),
        { ...one("op", ["IncDecOp"]), blank: "++" },
      ],
    },
    SendStatement: {
      kind: "send",
      label: "send",
      describe: "send ${value} to ${channel}",
      slots: [
        one("channel", ["#0"]),
        { ...one("value", ["#1"]), before: " <- " },
      ],
    },
    ReceiveDeclare: {
      kind: "declare",
      label: "receive into new variables",
      describe: "new ${names}, received from ${value}",
      slots: [
        { ...list("names", ["DefName"]), after: ":=" },
        { ...one("value", "*"), before: " := " },
      ],
    },
    ReceiveAssign: {
      kind: "assign",
      label: "receive into variables",
      describe: "set ${targets}, received from ${value}",
      slots: [
        list("targets", ["@before:="]),
        { ...one("value", "*"), before: " = " },
      ],
    },

    BinaryExp: {
      kind: "binary",
      label: "operation",
      describe: "${left} ${rest.spaced}",
      slots: [one("left", ["#0"]), { ...list("rest", "*"), operands: true }],
    },
    UnaryExp: {
      kind: "unary",
      label: "unary operation",
      describe: "${op} ${value}",
      slots: [
        { ...one("op", ["ArithOp", "LogicOp", "BitOp", "DerefOp"]), blank: "" },
        one("value", "*"),
      ],
    },
    Receive: {
      kind: "receive",
      label: "receive",
      keyword: "<-",
      describe: "receive from ${value}",
      slots: [one("value", ["#0"])],
    },
    ParenthesizedExpr: {
      kind: "paren",
      label: "parentheses",
      describe: "${parts.spaced} in parentheses",
      slots: [{ ...list("parts", "*"), required: true }],
    },
    SelectorExpr: {
      kind: "member",
      label: "selector",
      describe: "${field} of ${object}",
      slots: [one("object", ["#0"]), { ...one("field", ["#1"]), before: "." }],
    },
    IndexExpr: {
      kind: "index",
      label: "index",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), { ...list("index", "*"), required: true }],
    },
    SliceExpr: {
      ...sliceRow([], "all of ${object}, as a slice"),
      shows: ["[", ":", "]"],
    },
    SliceFrom: sliceRow(["low"], "slice of ${object} from ${low}"),
    SliceTo: sliceRow(["high"], "slice of ${object} up to ${high}"),
    SliceBoth: sliceRow(
      ["low", "high"],
      "slice of ${object} from ${low} up to ${high}"
    ),
    SliceFull: sliceRow(
      ["low", "high", "max"],
      "slice of ${object} from ${low} up to ${high}, with capacity ${max}"
    ),
    TypeAssertion: {
      kind: "cast",
      label: "type assertion",
      describe: "${value} asserted to be ${type}",
      shows: ["."],
      slots: [one("value", ["#0"]), one("type", "*")],
    },
    Conversion: {
      kind: "cast",
      label: "conversion",
      describe: "${value} converted to ${type}",
      slots: [one("type", ["#0"]), one("value", ["#1"])],
    },
    CallExpr: {
      kind: "call",
      label: "call",
      describe: "call to ${func} with ${args.length|argument|arguments}",
      slots: [one("func", ["#0"]), list("args", "*")],
    },
    SpreadCall: {
      kind: "call",
      label: "call, spreading the last argument",
      describe:
        "call to ${func} with ${args.length|argument|arguments}, the last spread",
      shows: ["..."],
      slots: [one("func", ["#0"]), { ...list("args", "*"), after: "..." }],
    },
    ParameterizedExpr: {
      kind: "generic",
      label: "generic function",
      describe: "${func} of ${types}",
      slots: [one("func", ["#0"]), one("types", ["TypeArgs"])],
    },
    TypedLiteral: {
      kind: "composite",
      label: "composite literal",
      describe: "${type} with ${value.describe}",
      slots: [one("type", ["#0"]), one("value", ["LiteralValue"])],
    },
    LiteralValue: members("elements", "elements", "element", "elements"),
    KeyedElement: {
      kind: "field-value",
      label: "keyed element",
      describe: "${key} set to ${value}",
      slots: [one("key", ["Key"]), { ...one("value", "*"), before: ": " }],
    },

    IfStatement: ifRow,
    // (`if err != nil { return ... }`: see `kindOf`)
    ErrorCheck: { ...ifRow, kind: "error-check", label: "error check" },
    ForStatement: {
      kind: "for",
      label: "for loop",
      keyword: "for",
      describe: "loop[?header: for ${header.describe}]: ${body.describe}",
      slots: [list("header", "*"), one("body", ["Block"])],
    },
    ForClause: {
      kind: "for-clause",
      label: "loop clauses",
      describe: "${clauses.spaced}",
      slots: [list("clauses", "*")],
    },
    RangeDeclare: {
      kind: "range",
      label: "range with new variables",
      describe: "${names} in range of ${value}",
      slots: [
        { ...list("names", ["DefName"]), after: ":=" },
        { ...one("value", "*"), before: " := range " },
      ],
    },
    RangeAssign: {
      kind: "range",
      label: "range",
      describe: "${targets} in range of ${value}",
      slots: [
        list("targets", ["@before:range"]),
        // (`for range xs`: with no names there is no sign)
        { ...one("value", "*"), before: " = range ", or: ["= range", "range"] },
      ],
    },
    SwitchStatement: {
      kind: "switch",
      label: "switch",
      keyword: "switch",
      describe:
        "switch[?value: on ${value}][?init:, after ${init.describe}]: ${body.describe}",
      slots: [
        { ...list("init", ["@before:;"]), after: ";" },
        list("value", "*"),
        one("body", ["SwitchBlock"]),
      ],
    },
    TypeSwitchStatement: {
      kind: "switch",
      label: "type switch",
      keyword: "switch",
      describe:
        "switch on the type of ${value}[?name:, as ${name}]: ${body.describe}",
      shows: [":=", ".", "(", ")"],
      slots: [
        { ...list("init", ["@before:;"]), after: ";" },
        { ...list("name", ["DefName"]), after: ":=" },
        one("value", "*"),
        one("body", ["SwitchBlock"]),
      ],
    },
    SelectStatement: {
      kind: "switch",
      label: "select",
      keyword: "select",
      describe: "select: ${body.describe}",
      slots: [one("body", ["SelectBlock"])],
    },
    SwitchBlock: cases,
    SelectBlock: cases,
    Case: {
      kind: "case",
      label: "case",
      keyword: "case",
      describe: "case ${values.describe}",
      slots: [{ ...list("values", "*"), required: true }],
    },
    DefaultCase: leaf("case", "default case"),

    ReturnStatement: {
      kind: "return",
      label: "return",
      keyword: "return",
      describe: "return[?value: ${value}]",
      slots: [{ ...list("value", "*"), first: afterSpace }],
    },
    Break: jump("break"),
    Continue: jump("continue"),
    Goto: jump("goto", "go to", true),
    FallthroughStatement: leaf("jump", "fall through"),
    GoStatement: keyworded("go", "go", "start a goroutine: ${value.describe}"),
    DeferStatement: keyworded("defer", "defer", "defer ${value.describe}"),
    LabeledStatement: {
      kind: "labeled",
      label: "labeled statement",
      describe: "label ${label}[?statement:, ${statement.describe}]",
      shows: [":"],
      slots: [
        { ...list("label", ["LabelName#0"]), after: ":" },
        list("statement", "*"),
      ],
    },
  },
  // (`make` and `new` before a type are words of the grammar and not names: they are the called name all the same, as in `make(x)`)
  textRuns: { names: ["make", "new"], row: "MakeName" },
  lineComment: "//",
  trailingComma: true,
  separators: {
    args: ", ",
    params: ", ",
    names: ", ",
    targets: ", ",
    value: ", ",
    values: ", ",
    types: " | ",
    index: ", ",
    elements: ", ",
    clauses: "; ",
    header: " ",
    roots: "\n",
  },
  // eslint-disable-next-line complexity -- flat: one case per node type
  kindOf: (n: SyntaxNode, text: string) => {
    // (a declaration with no parentheses is ONE block: its spec is looked through)
    const single = (decl: string) =>
      n.parent?.name === decl ? "Declared" : undefined;
    switch (n.name) {
      case "IfStatement":
        return errorCheck.test(text.slice(n.from, n.to))
          ? "ErrorCheck"
          : undefined;
      case "TypeName":
        return typeFamily(text.slice(n.from, n.to));
      case "ImportDecl":
        return hasChild(n, "SpecList") ? "ImportGroup" : undefined;
      // (the parentheses of a group are the group's own: its declarations are its blocks)
      case "SpecList":
        return "Specs";
      case "ImportSpec":
        return hasChild(n, ".") ? "DotImport" : undefined;
      case "VarDecl":
        if (hasChild(n, "SpecList")) return "VarGroup";
        return hasChild(n, "var") ? undefined : "ShortVarDecl";
      case "VarSpec":
        return single("VarDecl");
      case "ConstDecl":
        return hasChild(n, "SpecList") ? "ConstGroup" : undefined;
      case "ConstSpec":
        return single("ConstDecl");
      case "TypeDecl": {
        if (hasChild(n, "SpecList")) return "TypeGroup";
        const s = n.getChild("TypeSpec");
        return s && hasChild(s, "=") ? "TypeAlias" : undefined;
      }
      case "TypeSpec":
        return single("TypeDecl");
      case "Parameters": {
        // (the result of a function in parentheses, and the receiver of a method, are blocks; its parameters are not)
        let before = n.prevSibling;
        while (before && /Comment$/.test(before.name))
          before = before.prevSibling;
        if (before?.name === "Parameters") return "Results";
        return n.parent?.name === "MethodDecl" && before?.name === "func"
          ? "Receiver"
          : undefined;
      }
      case "Parameter":
        return hasChild(n, "...") ? "VariadicParameter" : undefined;
      case "FieldDecl":
        return hasChild(n, "*") ? "EmbeddedPointer" : undefined;
      case "Assignment":
        return hasChild(n, "UpdateOp") ? "UpdateAssignment" : undefined;
      case "ReceiveStatement":
        return hasChild(n, ":=")
          ? "ReceiveDeclare"
          : hasChild(n, "=")
            ? "ReceiveAssign"
            : undefined;
      case "UnaryExp":
        return hasChild(n, "<-") ? "Receive" : undefined;
      case "SliceExpr": {
        const colons = n.getChildren(":");
        if (colons.length > 1) return "SliceFull";
        const open = n.getChild("[");
        const close = n.getChild("]");
        if (!colons.length || !open || !close) return undefined;
        const low = colons[0].prevSibling?.from !== open.from;
        const high = colons[0].nextSibling?.from !== close.from;
        return low && high
          ? "SliceBoth"
          : low
            ? "SliceFrom"
            : high
              ? "SliceTo"
              : undefined;
      }
      case "CallExpr":
        return n.getChild("Arguments")?.getChild("...")
          ? "SpreadCall"
          : undefined;
      case "Element":
        return hasChild(n, "Key") ? "KeyedElement" : undefined;
      case "RangeClause":
        return hasChild(n, ":=") ? "RangeDeclare" : "RangeAssign";
      case "Case":
        return hasChild(n, "default") ? "DefaultCase" : undefined;
      case "GotoStatement":
        return hasChild(n, "break")
          ? "Break"
          : hasChild(n, "continue")
            ? "Continue"
            : "Goto";
      default:
        return undefined;
    }
  },
  separatorFor: (slot, text) => {
    // (two statements on one line need a `;`)
    const line = lineSeparator("; ")(slot, text);
    if (line !== undefined) return line;
    if (
      /^(fields|members|specs|elements)$/.test(slot.name) &&
      slot.nodes.length
    ) {
      const at = slot.nodes[0].from;
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      const comma = slot.name === "elements" ? "," : "";
      if (!before.trim()) return comma + "\n" + before;
      return comma ? ", " : "; ";
    }
    return undefined;
  },
  emptyChange(slot, text, snippet) {
    // (an empty parameter list: the block does not end with its `)`)
    if (slot.name !== "params") return undefined;
    const o = slot.owner;
    const name = /^(method|function)$/.test(o.kind)
      ? o.slots.find((s) => s.name === "name")?.nodes[0]
      : undefined;
    const at = emptyParameters(text.slice(0, o.to), name ? name.to : o.from);
    return at < 0 ? undefined : { from: at, to: at, insert: snippet };
  },
  statementSlots: ["body", "roots"],
  templates: {
    variable: { text: "${name|x} := ${value}", kind: "declare", stmt: true },
    function: {
      text: "func ${name|run}(${param|x} ${type|int}) {\n\t${body}\n}",
      kind: "function",
      stmt: true,
    },
    call: { text: "${func}(${arg})", kind: "call" },
    "if-else": {
      text: "if ${test} {\n\t${then}\n} else {\n\t${else}\n}",
      kind: "if",
      stmt: true,
    },
    while: { text: "for ${test} {\n\t${body}\n}", kind: "for", stmt: true },
    for: {
      text: "for ${i|i} := 0; ${i|i} < ${n}; ${i|i}++ {\n\t${body}\n}",
      kind: "for",
      stmt: true,
    },
    "for-range": {
      text: "for ${i|_}, ${item|x} := range ${items} {\n\t${body}\n}",
      kind: "for",
      stmt: true,
    },
    switch: {
      text: "switch ${value} {\ncase ${case}:\n\t${body}\n}",
      kind: "switch",
      stmt: true,
    },
    struct: {
      text: "type ${name|Point} struct {\n\t${field|X} ${type|int}\n}",
      kind: "type-definition",
      stmt: true,
    },
    return: { text: "return ${value}", kind: "return", stmt: true },
    print: { text: "fmt.Println(${value})", kind: "call", stmt: true },
    go: { text: "go ${func}()", kind: "go", stmt: true },
    defer: { text: "defer ${func}()", kind: "defer", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    slice: { text: "[]${type|int}{${a}, ${b}}", kind: "composite" },
  },
};
export { parser as goParser };
export const go = lezerLanguage(parser as never, goTable);

export { goEs } from "./spanish";
