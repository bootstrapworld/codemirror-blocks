// C# blocks, from a grammar of our own built on @lezer/java (csharp.grammar). Raw trees: spec/constructs.test.ts.
import { parser } from "./parser";
import type { SyntaxNode } from "@lezer/common";
import csharpCss from "./csharp.css";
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
  afterSign,
  afterWord,
  between,
  arraySizes,
  bareParameter,
} from "@bootstrapworld/cm6-blocks";
import { emptyChange } from "./empty";

// (a type is one block, read and edited as its text)
const typeNodes = [
  "PrimitiveType",
  "TypeName",
  "ScopedTypeName",
  "GenericType",
  "ArrayType",
  "NullableType",
  "var",
];
/**
 * The type families (the colour of a type in the stylesheet): a type block of a number, a string or a boolean carries it as its text's
 * class (`blocks-literal-number`, ...), the class a value of that type has. Each is a row of its own, picked by `kindOf` from the text.
 */
export const typeFamilies: Record<string, string> = {
  TypeNumber: "number",
  TypeString: "string",
  TypeBool: "boolean",
};
/** the nodes a slot for a type takes: the parser's, and the family rows that stand in for them */
const typeTakes = [...typeNodes, ...Object.keys(typeFamilies)];
/** the family row (a key of `typeFamilies`) of the text of a type; undefined: it is in none */
function typeFamily(type: string): string | undefined {
  // (`System.Int32` is `Int32`, and `int?` is an `int` that may be null)
  const name = type.replace(/^(?:global::)?System\./, "").replace(/\s*\?$/, "");
  if (
    /^(?:s?byte|u?short|u?int|u?long|n[u]?int|float|double|decimal|S?Byte|U?Int(?:16|32|64|Ptr)|Single|Double|Decimal)$/.test(
      name
    )
  )
    return "TypeNumber";
  if (/^(?:char|string|Char|String)$/.test(name)) return "TypeString";
  if (/^(?:bool|Boolean)$/.test(name)) return "TypeBool";
  return undefined;
}
const type = () => one("type", typeTakes);
/** the attributes and modifiers before a declaration are one block, edited as text */
const modifiers = list("modifiers", ["Modifiers"]);
const MODS = "[?modifiers:${modifiers} ]";

const stmts = (
  kind: string,
  label: string,
  singular: string,
  plural: string
): BlockRow => ({
  kind,
  label,
  describe: `\${body.length|${singular}|${plural}}`,
  slots: [list("body", "*")],
  blank: "{ }",
});

/** a field or a local variable */
const declaration = (kind: string, label: string): BlockRow => ({
  kind,
  label,
  describe: `${MODS}${label} \${type} \${vars.describe}`,
  slots: [
    modifiers,
    type(),
    { ...list("vars", ["VariableDeclarator"]), required: true },
  ],
});

/** `body`: a method that is only declared (in an interface, or `abstract`) has none */
const method = (body: boolean): BlockRow => ({
  kind: "method",
  label: body ? "method" : "method signature",
  describe: `${MODS}${body ? "method" : "method signature"} \${name} with \${params.length|parameter|parameters}, returning \${type}`,
  slots: [
    modifiers,
    type(),
    one("name", ["Definition"]),
    { ...list("generics", ["TypeParameters"]), first: between("<", ">") },
    list("params", ["FormalParameter"]),
    { ...list("constraints", ["WhereClause"]), first: afterWord("where") },
    ...(body ? [one("body", ["Block", "ArrowBody"])] : []),
  ],
});

const typeDeclaration = (
  keyword: string,
  label: string,
  kind = "type-definition"
): BlockRow => ({
  kind,
  label,
  describe: `${MODS}${keyword} \${name}[?bases:, \${bases.describe}]: \${body.describe}`,
  slots: [
    modifiers,
    one("name", ["Definition"]),
    { ...list("generics", ["TypeParameters"]), first: between("<", ">") },
    { ...list("bases", ["BaseList"]), first: afterSign(":") },
    { ...list("constraints", ["WhereClause"]), first: afterWord("where") },
    one("body", ["ClassBody"]),
  ],
});

const assignment = (label: string, describe: string): BlockRow => ({
  kind: "assign",
  label,
  describe,
  slots: [
    one("target", ["#0"]),
    { ...one("op", ["AssignOp"]), blank: "=" },
    one("value", ["#2"]),
  ],
});

/** `get`, `set` or `init`, and what it does */
const accessor = (body: NonNullable<BlockRow["slots"]>): BlockRow => ({
  kind: "accessor",
  label: "accessor",
  describe: `${MODS}\${keyword}[?body:: \${body.describe}]`,
  slots: [modifiers, one("keyword", ["AccessorKeyword"]), ...body],
});

/** a statement that is a keyword and what it takes */
const worded = (
  kind: string,
  label: string,
  keyword: string,
  describe: string,
  slots: NonNullable<BlockRow["slots"]>
): BlockRow => ({ kind, label, keyword, describe, slots });

/** `?.` is the same block as `.`, written differently */
const access = (label: string, describe: string, dot: string): BlockRow => ({
  kind: "member",
  label,
  describe,
  slots: [one("object", ["#0"]), { ...one("field", ["#1"]), before: dot }],
});

const operators = [
  "ArithOp",
  "CompareOp",
  "LogicOp",
  "BitOp",
  "UpdateOp",
  "AssignOp",
];

export const csharpTable: BlockTable = {
  lang: "csharp",
  syntax: {
    pairs: { quotes: "\"'" },
    blockComment: ["/*", "*/"],
    strings: "\"'",
    multiline: "",
    stringPrefix: /[@$]+$/,
  },
  css: statementsCss + csharpCss,
  nodes: {
    IntegerLiteral: { ...leaf("literal", "number"), dataType: "number" },
    FloatingPointLiteral: { ...leaf("literal", "number"), dataType: "number" },
    StringLiteral: { ...leaf("literal", "string"), dataType: "string" },
    InterpolatedString: {
      ...leaf("literal", "interpolated string"),
      dataType: "string",
    },
    CharacterLiteral: {
      ...leaf("literal", "character"),
      dataType: "character",
    },
    BooleanLiteral: { ...leaf("literal", "boolean"), dataType: "boolean" },
    null: leaf("literal", "null"),
    Identifier: { ...leaf("literal", "name"), dataType: "symbol" },
    Definition: { ...leaf("literal", "name"), dataType: "symbol" },
    this: { ...leaf("literal", "this"), dataType: "symbol" },
    base: { ...leaf("literal", "base"), dataType: "symbol" },
    ScopedIdentifier: {
      ...leaf("literal", "qualified name"),
      dataType: "symbol",
    },
    Label: leaf("literal", "label"),
    ...rows(typeNodes, leaf("type", "type")),
    ...Object.fromEntries(
      Object.entries(typeFamilies).map(([k, family]) => [
        k,
        { ...leaf("type", "type"), dataType: family },
      ])
    ),
    CatchType: leaf("type", "exception type"),
    TypeArguments: leaf("type", "type arguments"),
    TypeParameters: leaf("type", "type parameters"),
    WhereClause: leaf("type", "type constraint"),
    Modifiers: leaf("keyword", "modifiers"),
    ParameterModifier: leaf("keyword", "parameter modifier"),
    AccessorKeyword: { ...leaf("keyword", "accessor"), blank: "get" },
    NotPattern: leaf("keyword", "not"),
    ...rows(operators, leaf("operator", "operator")),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    // (`#region`, `#if`: kept like a comment, but it goes with no block, see `attach`)
    Directive: { ...leaf("comment", "directive"), topLevelOnly: true },

    UsingDirective: {
      kind: "import",
      label: "using",
      keyword: "using",
      describe: "using [?alias:${alias} as ]${name}",
      slots: [
        { ...list("alias", ["Definition"]), after: "=" },
        one("name", ["Identifier", "ScopedIdentifier"]),
      ],
    },
    NamespaceDeclaration: {
      kind: "namespace",
      label: "namespace",
      keyword: "namespace",
      describe: "namespace ${name}[?body:: ${body.describe}]",
      slots: [
        one("name", ["Identifier", "ScopedIdentifier"]),
        { ...list("body", ["NamespaceBody"]), required: true, blank: "{ }" },
      ],
    },
    NamespaceBody: stmts(
      "namespacebody",
      "namespace body",
      "declaration",
      "declarations"
    ),
    ClassDeclaration: typeDeclaration("class", "class"),
    StructDeclaration: typeDeclaration("struct", "struct", "struct-definition"),
    InterfaceDeclaration: typeDeclaration(
      "interface",
      "interface",
      "interface-definition"
    ),
    EnumDeclaration: {
      kind: "type-definition",
      label: "enum",
      describe: `${MODS}enum \${name}[?bases:, \${bases.describe}]: \${body.describe}`,
      slots: [
        modifiers,
        one("name", ["Definition"]),
        { ...list("bases", ["BaseList"]), first: afterSign(":") },
        one("body", ["EnumBody"]),
      ],
    },
    DelegateDeclaration: {
      kind: "method",
      label: "delegate",
      describe: `${MODS}delegate \${name} with \${params.length|parameter|parameters}, returning \${type}`,
      slots: [
        modifiers,
        type(),
        one("name", ["Definition"]),
        { ...list("generics", ["TypeParameters"]), first: between("<", ">") },
        list("params", ["FormalParameter"]),
        { ...list("constraints", ["WhereClause"]), first: afterWord("where") },
      ],
    },
    BaseList: {
      kind: "clause",
      label: "base types",
      keyword: ":",
      describe: "based on ${types.and}",
      slots: [{ ...list("types", "*"), required: true }],
    },
    ClassBody: stmts("classbody", "class body", "member", "members"),
    EnumBody: {
      kind: "enumbody",
      blank: "{ }",
      label: "enum body",
      describe: "${constants.length|constant|constants}",
      slots: [list("constants", ["EnumConstant"])],
    },
    EnumConstant: {
      kind: "constant",
      label: "enum constant",
      describe: "constant ${name}[?value:, equal to ${value}]",
      slots: [
        list("modifiers", ["AttributeList"]),
        one("name", ["Definition"]),
        { ...list("value", ["@after:AssignOp"]), before: " = " },
      ],
    },
    AttributeList: leaf("keyword", "attribute"),
    FieldDeclaration: declaration("field", "field"),
    LocalVariableDeclaration: declaration("declare", "declare"),
    VariableDeclarator: {
      kind: "variable",
      label: "variable",
      describe: "${name}[?value:, set to ${value}]",
      slots: [
        one("name", ["Definition"]),
        { ...list("value", ["@after:AssignOp"]), before: " = " },
      ],
    },
    PropertyDeclaration: {
      kind: "property",
      label: "property",
      describe: `${MODS}property \${type} \${name}[?accessors:, with \${accessors.describe}][?body:, \${body.describe}][?value:, set to \${value}]`,
      slots: [
        modifiers,
        type(),
        one("name", ["Definition"]),
        {
          ...list("accessors", ["AccessorList"]),
          required: true,
          blank: "{ get; }",
        },
        list("body", ["ArrowBody"]),
        // (`string S { get; } = "a";`: the value has a `;` of its own (empty.ts), and one with an arrow has none)
        {
          ...list("value", ["@after:AssignOp"]),
          before: " = ",
          after: ";",
          first: false,
        },
      ],
    },
    AccessorList: {
      ...stmts("accessors", "accessors", "accessor", "accessors"),
      slots: [{ ...list("body", "*"), required: true, blank: "get;" }],
    },
    Accessor: accessor([
      { ...list("body", ["Block"]), required: true, blank: ";" },
    ]),
    // (`get => 1;`: its `;` is there already)
    ArrowAccessor: accessor([list("body", ["ArrowBody"])]),
    ArrowBody: {
      kind: "arrow",
      label: "expression body",
      keyword: "=>",
      describe: "gives ${value}",
      slots: [one("value", ["#0"])],
      blank: "=> ___",
    },
    MethodDeclaration: method(true),
    MethodSignature: method(false),
    ConstructorDeclaration: {
      kind: "method",
      label: "constructor",
      describe: `${MODS}constructor \${name} with \${params.length|parameter|parameters}`,
      slots: [
        modifiers,
        one("name", ["Definition"]),
        list("params", ["FormalParameter"]),
        list("init", ["ConstructorInitializer"]),
        one("body", ["Block", "ArrowBody"]),
      ],
    },
    BaseInitializer: {
      ...worded(
        "call",
        "base constructor call",
        "base",
        "call to the base constructor with ${args.length|argument|arguments}",
        [list("args", ["ArgumentList"])]
      ),
      shows: [":"],
    },
    ThisInitializer: {
      ...worded(
        "call",
        "constructor call",
        "this",
        "call to this constructor with ${args.length|argument|arguments}",
        [list("args", ["ArgumentList"])]
      ),
      shows: [":"],
    },
    FormalParameter: {
      kind: "parameter",
      label: "parameter",
      describe: `${MODS}parameter [?mode:\${mode} ]\${type} \${name}[?value:, default \${value}]`,
      slots: [
        modifiers,
        list("mode", ["ParameterModifier"]),
        type(),
        one("name", ["Definition"]),
        { ...list("value", ["@after:AssignOp"]), before: " = " },
      ],
    },

    Block: stmts("block", "block", "statement", "statements"),
    ExpressionStatement: {
      kind: "statement",
      label: "statement",
      describe: "${expr.describe}",
      slots: [one("expr", ["#0"])],
    },
    IfStatement: worded("if", "if", "if", "if ${test}[?else:, with an else]", [
      one("test", ["#0"]),
      { ...one("then", ["#1"]), blank: "{ }" },
      {
        ...list("else", ["@after:else"]),
        before: " else ",
        first: afterElse(";"),
      },
    ]),
    WhileStatement: worded("while", "while", "while", "while ${test}", [
      one("test", ["#0"]),
      { ...one("body", ["#1"]), blank: "{ }" },
    ]),
    DoStatement: worded(
      "do",
      "do-while",
      "do",
      "do ${body.describe}, while ${test}",
      [
        { ...one("body", ["#0"]), blank: "{ }" },
        { ...one("test", ["#1"]), before: " while " },
      ]
    ),
    ForStatement: worded(
      "for",
      "for loop",
      "for",
      "for loop[?parts: over ${parts.header}]: ${body.describe}",
      [
        { ...list("parts", ["ForSpec"]), places: ";" },
        { ...one("body", []), take: "*", blank: "{ }" },
      ]
    ),
    ForEachStatement: worded(
      "for",
      "for-each loop",
      "foreach",
      "for each ${type} ${name} in ${iterable}: ${body.describe}",
      [
        type(),
        one("name", ["Definition"]),
        { ...one("iterable", ["ForSpec"]), before: " in " },
        { ...one("body", []), take: "*", blank: "{ }" },
      ]
    ),
    ReturnStatement: worded(
      "return",
      "return",
      "return",
      "return[?value: ${value}]",
      [list("value", "*")]
    ),
    BreakStatement: worded("jump", "break", "break", "break", []),
    ContinueStatement: worded("jump", "continue", "continue", "continue", []),
    YieldReturn: worded(
      "return",
      "yield return",
      "yield return",
      "yield return ${value}",
      [one("value", ["#0"])]
    ),
    YieldBreak: worded("jump", "yield break", "yield break", "yield break", []),
    ThrowStatement: worded(
      "throw",
      "throw",
      "throw",
      "throw[?value: ${value}]",
      [list("value", "*")]
    ),
    LockStatement: worded(
      "lock",
      "lock",
      "lock",
      "lock on ${lock}: ${body.describe}",
      [one("lock", ["#0"]), { ...one("body", []), take: "*", blank: "{ }" }]
    ),
    UsingStatement: worded(
      "using",
      "using statement",
      "using",
      "using ${resource}: ${body.describe}",
      [
        one("resource", ["ResourceSpecification"]),
        { ...one("body", []), take: "*", blank: "{ }" },
      ]
    ),
    Resource: {
      kind: "variable",
      label: "resource",
      describe: "resource ${type} ${var.describe}",
      slots: [type(), one("var", ["VariableDeclarator"])],
    },
    LabeledStatement: {
      kind: "labeled",
      label: "labeled statement",
      describe: "label ${label}: ${body.describe}",
      slots: [
        one("label", ["Label"]),
        { ...one("body", []), take: "*", before: ": ", blank: "{ }" },
      ],
    },
    SwitchStatement: worded(
      "switch",
      "switch",
      "switch",
      "switch on ${test}: ${body.describe}",
      [one("test", ["#0"]), one("body", ["SwitchBlock"])]
    ),
    SwitchBlock: stmts("switchbody", "cases", "item", "items"),
    CaseLabel: worded(
      "case",
      "case",
      "case",
      "case ${values.and}[?guard:, when ${guard}]",
      [
        { ...list("values", "*"), required: true },
        { ...list("guard", ["SwitchGuard"]), before: " when " },
      ]
    ),
    DefaultLabel: { ...leaf("case", "default case"), describe: "default" },
    TypePattern: {
      kind: "pattern",
      label: "type pattern",
      describe: "${type} called ${name}",
      slots: [type(), one("name", ["Definition"])],
    },
    SwitchExpression: {
      kind: "switch-value",
      label: "switch expression",
      describe: "switch on ${test}: ${arms.describe}",
      slots: [one("test", ["#0"]), one("arms", ["SwitchExpressionBody"])],
    },
    SwitchExpressionBody: {
      kind: "arms",
      blank: "{ }",
      label: "switch arms",
      describe: "${body.length|choice|choices}",
      slots: [list("body", "*")],
    },
    SwitchArm: {
      kind: "rule",
      label: "switch arm",
      describe: "${pattern.spaced}: ${value}",
      slots: [
        { ...list("pattern", ["SwitchPattern"]), required: true },
        { ...list("guard", ["SwitchGuard"]), before: " when " },
        { ...one("value", []), take: "*", before: " => " },
      ],
    },
    TryStatement: worded(
      "try",
      "try",
      "try",
      "try: ${body.describe}[?handlers:, ${handlers.length|handler|handlers}]",
      [one("body", ["Block#0"]), list("handlers", "*")]
    ),
    CatchClause: worded(
      "catch",
      "catch",
      "catch",
      "catch[?type: ${type}][?name: ${name}]: ${body.describe}",
      [
        list("type", ["CatchType"]),
        list("name", ["Definition"]),
        {
          ...list("filter", ["CatchFilter"]),
          before: " when ",
          required: true,
        },
        one("body", ["Block"]),
      ]
    ),
    FinallyClause: worded(
      "finally",
      "finally",
      "finally",
      "finally: ${body.describe}",
      [one("body", ["Block"])]
    ),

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
        { ...one("op", ["ArithOp", "LogicOp", "BitOp"]), blank: "" },
        one("value", ["#1"]),
      ],
    },
    UpdateExpression: {
      kind: "update",
      label: "update",
      describe: "${op} ${value}",
      slots: [{ ...one("op", ["UpdateOp"]), blank: "" }, one("value", ["#1"])],
    },
    PostfixUpdate: {
      kind: "update",
      label: "update",
      describe: "${value} ${op}",
      slots: [one("value", ["#0"]), { ...one("op", ["UpdateOp"]), blank: "" }],
    },
    AssignmentExpression: assignment("assignment", "set ${target} to ${value}"),
    UpdateAssignment: assignment(
      "compound assignment",
      "${target} ${op} ${value}"
    ),
    TernaryExpression: {
      kind: "conditional",
      label: "conditional",
      describe: "if ${test}, then ${then}, else ${else}",
      slots: [
        one("test", ["#0"]),
        { ...one("then", ["#2"]), before: " ? " },
        { ...one("else", ["#3"]), before: " : " },
      ],
    },
    IsExpression: {
      kind: "instanceof",
      label: "type test",
      describe: "${value} is [?not:not ]${type}[?name: called ${name}]",
      slots: [
        one("value", ["#0"]),
        list("not", ["NotPattern"]),
        {
          ...one("type", [...typeTakes, "ConstantPattern"]),
          before: " is ",
        },
        list("name", ["Definition"]),
      ],
    },
    AsExpression: {
      kind: "cast",
      label: "as cast",
      describe: "${value} as ${type}",
      slots: [one("value", ["#0"]), { ...one("type", ["#1"]), before: " as " }],
    },
    CastExpression: {
      kind: "cast",
      label: "cast",
      describe: "${value} cast to ${type}",
      slots: [one("type", ["#0"]), one("value", ["#1"])],
    },
    AwaitExpression: worded("unary", "await", "await", "await ${value}", [
      one("value", ["#0"]),
    ]),
    ThrowExpression: worded("throw", "throw", "throw", "throw ${value}", [
      one("value", ["#0"]),
    ]),
    TypeofExpression: worded("call", "typeof", "typeof", "type of ${type}", [
      type(),
    ]),
    DefaultExpression: worded(
      "call",
      "default value",
      "default",
      "default value[?type: of ${type}]",
      [{ ...list("type", "*"), required: true }]
    ),
    ParenthesizedExpression: {
      kind: "paren",
      label: "parentheses",
      describe: "${parts.spaced} in parentheses",
      slots: [{ ...list("parts", "*"), required: true }],
    },
    LambdaExpression: {
      kind: "lambda",
      label: "lambda",
      modifiers: ["async"],
      describe:
        "lambda with ${params.length|parameter|parameters}: ${body.describe}",
      slots: [
        {
          ...list("params", ["FormalParameter", "Definition"]),
          required: bareParameter("=>"),
        },
        { ...one("body", []), take: "*", before: " => " },
      ],
    },
    MethodInvocation: {
      kind: "call",
      label: "method call",
      describe:
        "call to ${method}[?object: on ${object}] with ${args.length|argument|arguments}",
      shows: [".", "?."],
      slots: [
        { ...list("object", ["@before:MethodName"]), after: [".", "?."] },
        one("method", ["MethodName"]),
        list("types", ["TypeArguments"]),
        list("args", ["ArgumentList"]),
      ],
    },
    RefArgument: {
      kind: "argument",
      label: "reference argument",
      keyword: "$first",
      describe: "${keyword}[?type: ${type}] ${value}",
      slots: [list("type", typeTakes), { ...one("value", []), take: "*" }],
    },
    NamedArgument: {
      kind: "argument",
      label: "named argument",
      describe: "${name}: ${value}",
      slots: [one("name", ["#0"]), one("value", ["#1"])],
    },
    FieldAccess: access("field access", "${field} of ${object}", "."),
    NullAccess: access(
      "safe field access",
      "${field} of ${object}, if there is one",
      "?."
    ),
    ArrayAccess: {
      kind: "index",
      label: "array element",
      describe: "${object} at ${index.and}",
      slots: [one("object", ["#0"]), { ...list("index", "*"), required: true }],
    },
    ObjectCreationExpression: worded(
      "new",
      "new object",
      "new",
      "new object[?type: ${type}] with ${args.length|argument|arguments}[?init:, set up with ${init.describe}]",
      [
        list("type", typeTakes),
        list("args", ["ArgumentList"]),
        {
          ...list("init", ["ArrayInitializer"]),
          // (`new P { X = 1 }`: with no arguments there has to be one)
          required: (text, from) =>
            !text.slice(0, from).trimEnd().endsWith(")") && "{ }",
        },
      ]
    ),
    ArrayCreationExpression: worded(
      "new",
      "new array",
      "new",
      "new array[?type: of ${type}][?dims:, ${dims.describe}][?init:, ${init.describe}]",
      [
        { ...list("type", typeTakes), required: true },
        { ...list("dims", ["Dimension"]), required: arraySizes },
        { ...list("init", ["ArrayInitializer"]), required: true, blank: "{ }" },
      ]
    ),
    Dimension: {
      kind: "dimension",
      label: "array dimension",
      describe: "[?size:size ${size.and}]",
      slots: [{ ...list("size", "*"), required: true }],
    },
    ArrayInitializer: {
      kind: "array",
      label: "list",
      describe: "list of ${elements.length|item|items}",
      slots: [list("elements", "*")],
    },
  },
  lineComment: "//",
  directive: "#",
  separators: {
    params: ", ",
    args: ", ",
    elements: ", ",
    constants: ", ",
    types: ", ",
    vars: ", ",
    index: ", ",
    size: ", ",
    modifiers: " ",
    parts: "; ",
    roots: "\n",
  },
  emptyChange,
  attach: ({ comment }) => (comment.value?.startsWith("#") ? null : "default"),
  kindOf: (n: SyntaxNode, text: string) => {
    switch (n.name) {
      case "PrimitiveType":
      case "TypeName":
      case "ScopedTypeName":
      case "NullableType":
        return typeFamily(text.slice(n.from, n.to));
      // (the parentheses of `if (x)` are the statement's own: the condition is the block in the slot)
      case "ParenthesizedExpression":
        return n.parent &&
          /^(IfStatement|WhileStatement|DoStatement|SwitchStatement|LockStatement|CatchFilter)$/.test(
            n.parent.name
          ) &&
          n.parent.getChild("ParenthesizedExpression")?.from === n.from
          ? "Condition"
          : undefined;
      case "Accessor":
        return n.getChild("ArrowBody") ? "ArrowAccessor" : undefined;
      case "SwitchLabel":
        return n.firstChild?.name === "default" ? "DefaultLabel" : "CaseLabel";
      case "MethodDeclaration":
        return n.getChild("Block") || n.getChild("ArrowBody")
          ? undefined
          : "MethodSignature";
      case "ConstructorInitializer":
        return n.getChild("this") ? "ThisInitializer" : "BaseInitializer";
      case "YieldStatement":
        return n.getChild("break") ? "YieldBreak" : "YieldReturn";
      case "FieldAccess":
        return n.getChild("?.") ? "NullAccess" : undefined;
      case "AssignmentExpression": {
        const op = n.getChild("AssignOp");
        return op && text.slice(op.from, op.to) !== "="
          ? "UpdateAssignment"
          : undefined;
      }
      case "UpdateExpression":
        return n.firstChild?.name === "UpdateOp" ? undefined : "PostfixUpdate";
      default:
        return undefined;
    }
  },
  separatorFor: (slot, text) => {
    // (the constants of an enum, and the arms of a switch expression, each start a line when the first does)
    if (
      (slot.name === "constants" ||
        (slot.name === "body" && slot.owner.kind === "arms")) &&
      slot.nodes.length
    ) {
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
      text: "${type|int} ${name|x} = ${value};",
      kind: "declare",
      stmt: true,
    },
    method: {
      text: "public ${type|void} ${name|Run}() {\n    ${body};\n}",
      kind: "method",
      stmt: true,
    },
    class: {
      text: "public class ${name|Player} : MonoBehaviour {\n    public float ${field|speed};\n}",
      kind: "type-definition",
      stmt: true,
    },
    property: {
      text: "public ${type|int} ${name|Score} { get; set; }",
      kind: "property",
      stmt: true,
    },
    call: { text: "${method|Run}(${arg})", kind: "call" },
    "if-else": {
      text: "if (${test}) {\n    ${then};\n} else {\n    ${else};\n}",
      kind: "if",
      stmt: true,
    },
    while: {
      text: "while (${test}) {\n    ${body};\n}",
      kind: "while",
      stmt: true,
    },
    for: {
      text: "for (int ${i|i} = 0; ${i|i} < ${n}; ${i|i}++) {\n    ${body};\n}",
      kind: "for",
      stmt: true,
    },
    foreach: {
      text: "foreach (var ${item|item} in ${items}) {\n    ${body};\n}",
      kind: "for",
      stmt: true,
    },
    switch: {
      text: "switch (${value}) {\n    case ${label|1}:\n        break;\n}",
      kind: "switch",
      stmt: true,
    },
    try: {
      text: "try {\n    ${body};\n} catch (Exception ${e|e}) {\n    ${handler};\n}",
      kind: "try",
      stmt: true,
    },
    return: { text: "return ${value};", kind: "return", stmt: true },
    print: {
      text: "Console.WriteLine(${value});",
      kind: "statement",
      stmt: true,
    },
    log: { text: "Debug.Log(${value});", kind: "statement", stmt: true },
    new: { text: "new ${type|Vector3}()", kind: "new" },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export { parser as csharpParser };
export const csharp = lezerLanguage(parser as never, csharpTable);

export { csharpEs } from "./spanish";
