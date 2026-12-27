// Java blocks from @lezer/java. Raw trees: spec/constructs.test.ts.
// (@lezer/java is held at 1.1.x: from 1.2.0 on, the `>>` that closes `List<List<Integer>>` is read as a shift)
import { parser } from "@lezer/java";
import type { SyntaxNode } from "@lezer/common";
import javaCss from "./java.css";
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
  "AnnotatedType",
  "void",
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
  // (`java.lang.String` is `String`)
  const name = type.replace(/^java\.(?:lang|math)\./, "");
  if (
    /^(?:byte|short|int|long|float|double|Byte|Short|Integer|Long|Float|Double|Number|BigInteger|BigDecimal)$/.test(
      name
    )
  )
    return "TypeNumber";
  if (/^(?:char|Character|String)$/.test(name)) return "TypeString";
  if (/^(?:boolean|Boolean)$/.test(name)) return "TypeBool";
  return undefined;
}
const type = () => one("type", typeTakes);
/** the modifiers and annotations before a declaration are one block, edited as text */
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

/** `extends`, `implements`, `throws`: a word and what it names, which come and go together */
const clause = (keyword: string, label: string): BlockRow => ({
  kind: "clause",
  label,
  keyword,
  describe: `${keyword} \${types.and}`,
  slots: [{ ...list("types", "*"), required: true }],
});

/** a field, a constant of an interface or a local variable */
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
    list("generics", ["TypeParameters"]),
    type(),
    one("name", ["Definition"]),
    list("params", ["FormalParameter", "SpreadParameter", "ReceiverParameter"]),
    list("dims", ["Dimension"]),
    { ...list("throws", ["Throws"]), first: afterWord("throws") },
    ...(body ? [one("body", ["Block"])] : []),
  ],
});

const typeDeclaration = (
  keyword: string,
  label: string,
  body: string,
  extra: ReturnType<typeof list>[]
): BlockRow => ({
  kind: "type-definition",
  label,
  describe: `${MODS}${keyword} \${name}${extra
    .filter((s) => s.name !== "generics")
    .map((s) => `[?${s.name}:, \${${s.name}.describe}]`)
    .join("")}: \${body.describe}`,
  slots: [
    modifiers,
    one("name", ["Definition"]),
    ...extra,
    one("body", [body]),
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

const operators = [
  "ArithOp",
  "CompareOp",
  "LogicOp",
  "BitOp",
  "UpdateOp",
  "AssignOp",
];

export const javaTable: BlockTable = {
  lang: "java",
  syntax: {
    pairs: { quotes: "\"'" },
    blockComment: ["/*", "*/"],
    strings: "\"'",
    multiline: "",
    tripleQuotes: true,
  },
  css: statementsCss + javaCss,
  nodes: {
    IntegerLiteral: { ...leaf("literal", "number"), dataType: "number" },
    FloatingPointLiteral: { ...leaf("literal", "number"), dataType: "number" },
    StringLiteral: { ...leaf("literal", "string"), dataType: "string" },
    TextBlock: { ...leaf("literal", "string"), dataType: "string" },
    CharacterLiteral: {
      ...leaf("literal", "character"),
      dataType: "character",
    },
    BooleanLiteral: { ...leaf("literal", "boolean"), dataType: "boolean" },
    null: leaf("literal", "null"),
    Identifier: { ...leaf("literal", "name"), dataType: "symbol" },
    Definition: { ...leaf("literal", "name"), dataType: "symbol" },
    this: { ...leaf("literal", "this"), dataType: "symbol" },
    super: { ...leaf("literal", "super"), dataType: "symbol" },
    ScopedIdentifier: {
      ...leaf("literal", "qualified name"),
      dataType: "symbol",
    },
    Asterisk: leaf("literal", "everything"),
    Label: leaf("literal", "label"),
    ClassLiteral: leaf("literal", "class literal"),
    ...rows(typeNodes, leaf("type", "type")),
    ...Object.fromEntries(
      Object.entries(typeFamilies).map(([k, family]) => [
        k,
        { ...leaf("type", "type"), dataType: family },
      ])
    ),
    CatchType: leaf("type", "exception type"),
    Wildcard: leaf("type", "wildcard"),
    TypeArguments: leaf("type", "type arguments"),
    TypeParameters: leaf("type", "type parameters"),
    TypePattern: leaf("pattern", "type pattern"),
    Modifiers: leaf("keyword", "modifiers"),
    ...rows(operators, leaf("operator", "operator")),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },

    PackageDeclaration: {
      kind: "import",
      label: "package",
      keyword: "package",
      describe: "package ${name}",
      slots: [one("name", ["Identifier", "ScopedIdentifier"])],
    },
    ImportDeclaration: {
      kind: "import",
      label: "import",
      keyword: "import",
      describe: "import ${name}[?star:, everything]",
      slots: [
        one("name", ["Identifier", "ScopedIdentifier"]),
        { ...list("star", ["Asterisk"]), before: ".", first: false },
      ],
    },
    ClassDeclaration: typeDeclaration("class", "class", "ClassBody", [
      { ...list("generics", ["TypeParameters"]), first: between("<", ">") },
      { ...list("superclass", ["Superclass"]), first: afterWord("extends") },
      {
        ...list("interfaces", ["SuperInterfaces", "Permits"]),
        first: afterWord("implements"),
      },
    ]),
    InterfaceDeclaration: typeDeclaration(
      "interface",
      "interface",
      "InterfaceBody",
      [
        { ...list("generics", ["TypeParameters"]), first: between("<", ">") },
        {
          ...list("interfaces", ["ExtendsInterfaces", "Permits"]),
          first: afterWord("extends"),
        },
      ]
    ),
    EnumDeclaration: typeDeclaration("enum", "enum", "EnumBody", [
      {
        ...list("interfaces", ["SuperInterfaces"]),
        first: afterWord("implements"),
      },
    ]),
    Superclass: clause("extends", "superclass"),
    SuperInterfaces: clause("implements", "interfaces"),
    ExtendsInterfaces: clause("extends", "extended interfaces"),
    Throws: clause("throws", "throws clause"),
    Permits: clause("permits", "permitted types"),
    ClassBody: stmts("classbody", "class body", "member", "members"),
    InterfaceBody: stmts(
      "interfacebody",
      "interface body",
      "member",
      "members"
    ),
    EnumBody: {
      kind: "enumbody",
      blank: "{ }",
      label: "enum body",
      describe: "${constants.length|constant|constants}",
      slots: [
        list("constants", ["EnumConstant"]),
        list("members", ["EnumBodyDeclarations"]),
      ],
    },
    EnumConstant: {
      kind: "constant",
      label: "enum constant",
      describe: "constant ${name}[?args:, with ${args.and}]",
      slots: [
        list("modifiers", ["Modifiers"]),
        one("name", ["Definition"]),
        list("args", ["ArgumentList"]),
        list("body", ["ClassBody"]),
      ],
    },
    EnumBodyDeclarations: stmts(
      "classbody",
      "enum members",
      "member",
      "members"
    ),
    FieldDeclaration: declaration("field", "field"),
    ConstantDeclaration: declaration("field", "constant"),
    LocalVariableDeclaration: declaration("declare", "declare"),
    VariableDeclarator: {
      kind: "variable",
      label: "variable",
      describe: "${name}[?value:, set to ${value}]",
      slots: [
        one("name", ["Definition"]),
        list("dims", ["Dimension"]),
        { ...list("value", ["@after:AssignOp"]), before: " = " },
      ],
    },
    MethodDeclaration: method(true),
    MethodSignature: method(false),
    ConstructorDeclaration: {
      kind: "method",
      label: "constructor",
      describe: `${MODS}constructor \${name} with \${params.length|parameter|parameters}`,
      slots: [
        modifiers,
        list("generics", ["TypeParameters"]),
        one("name", ["Definition"]),
        list("params", [
          "FormalParameter",
          "SpreadParameter",
          "ReceiverParameter",
        ]),
        { ...list("throws", ["Throws"]), first: afterWord("throws") },
        one("body", ["ConstructorBody"]),
      ],
    },
    ConstructorBody: stmts("block", "block", "statement", "statements"),
    ExplicitConstructorInvocation: {
      kind: "call",
      label: "constructor call",
      keyword: "$first",
      describe:
        "call to ${keyword} constructor with ${args.length|argument|arguments}",
      slots: [list("args", ["ArgumentList"])],
    },
    FormalParameter: {
      kind: "parameter",
      label: "parameter",
      describe: `${MODS}parameter \${type} \${name}`,
      slots: [
        modifiers,
        type(),
        one("name", ["Definition"]),
        list("dims", ["Dimension"]),
      ],
    },
    SpreadParameter: {
      kind: "parameter",
      label: "variable-length parameter",
      describe: `${MODS}any number of \${type} \${var.describe}`,
      shows: ["..."],
      slots: [modifiers, type(), one("var", ["VariableDeclarator"])],
    },
    ReceiverParameter: leaf("parameter", "receiver parameter"),
    StaticInitializer: {
      kind: "block-expression",
      label: "static initializer",
      keyword: "static",
      describe: "static initializer: ${body.describe}",
      slots: [one("body", ["Block"])],
    },

    Block: stmts("block", "block", "statement", "statements"),
    ExpressionStatement: {
      kind: "statement",
      label: "statement",
      describe: "${expr.describe}",
      slots: [one("expr", ["#0"])],
    },
    IfStatement: {
      kind: "if",
      label: "if",
      keyword: "if",
      describe: "if ${test}[?else:, with an else]",
      slots: [
        one("test", ["#0"]),
        { ...one("then", ["#1"]), blank: "{ }" },
        {
          ...list("else", ["@after:else"]),
          before: " else ",
          first: afterElse(";"),
        },
      ],
    },
    WhileStatement: {
      kind: "while",
      label: "while",
      keyword: "while",
      describe: "while ${test}",
      slots: [one("test", ["#0"]), { ...one("body", ["#1"]), blank: "{ }" }],
    },
    DoStatement: {
      kind: "do",
      label: "do-while",
      keyword: "do",
      describe: "do ${body.describe}, while ${test}",
      slots: [
        { ...one("body", ["#0"]), blank: "{ }" },
        { ...one("test", ["#1"]), before: " while " },
      ],
    },
    ForStatement: {
      kind: "for",
      label: "for loop",
      keyword: "for",
      describe: "for loop[?parts: over ${parts.header}]: ${body.describe}",
      slots: [
        { ...list("parts", ["ForSpec"]), places: ";" },
        { ...one("body", []), take: "*", blank: "{ }" },
      ],
    },
    EnhancedForStatement: {
      kind: "for",
      label: "for-each loop",
      keyword: "for",
      describe: "for each ${type} ${name} in ${iterable}: ${body.describe}",
      slots: [
        list("modifiers", ["Modifiers"]),
        type(),
        one("name", ["Definition"]),
        { ...one("iterable", ["ForSpec"]), before: " : " },
        { ...one("body", []), take: "*", blank: "{ }" },
      ],
    },
    ReturnStatement: {
      kind: "return",
      label: "return",
      keyword: "return",
      describe: "return[?value: ${value}]",
      slots: [list("value", "*")],
    },
    BreakStatement: {
      kind: "jump",
      label: "break",
      keyword: "break",
      describe: "break[?label: ${label}]",
      slots: [{ ...list("label", "*"), first: afterSpace }],
    },
    ContinueStatement: {
      kind: "jump",
      label: "continue",
      keyword: "continue",
      describe: "continue[?label: ${label}]",
      slots: [{ ...list("label", "*"), first: afterSpace }],
    },
    ThrowStatement: {
      kind: "throw",
      label: "throw",
      keyword: "throw",
      describe: "throw ${value}",
      slots: [one("value", ["#0"])],
    },
    AssertStatement: {
      kind: "assert",
      label: "assert",
      keyword: "assert",
      describe: "assert ${test}[?message:, or else ${message}]",
      slots: [
        one("test", ["#0"]),
        { ...list("message", ["#1"]), before: " : " },
      ],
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
    SynchronizedStatement: {
      kind: "synchronized",
      label: "synchronized",
      keyword: "synchronized",
      describe: "synchronized on ${lock}: ${body.describe}",
      slots: [one("lock", ["#0"]), one("body", ["Block"])],
    },
    SwitchStatement: {
      kind: "switch",
      label: "switch",
      keyword: "switch",
      describe: "switch on ${test}: ${body.describe}",
      slots: [one("test", ["#0"]), one("body", ["SwitchBlock"])],
    },
    SwitchBlock: stmts("switchbody", "cases", "item", "items"),
    CaseLabel: {
      kind: "case",
      label: "case",
      keyword: "case",
      through: ":",
      describe: "case ${values.and}",
      slots: [{ ...list("values", "*"), required: true }],
    },
    DefaultLabel: {
      ...leaf("case", "default case"),
      blank: "case ___",
      through: ":",
      describe: "default",
    },
    SwitchRule: {
      kind: "rule",
      label: "case rule",
      describe: "${label.describe}: ${body.describe}",
      slots: [
        one("label", ["SwitchLabel"]),
        { ...one("body", []), take: "*", before: " -> ", blank: "{ }" },
      ],
    },
    TryStatement: {
      kind: "try",
      label: "try",
      keyword: "try",
      describe:
        "try: ${body.describe}[?handlers:, ${handlers.length|handler|handlers}]",
      slots: [one("body", ["Block#0"]), list("handlers", "*")],
    },
    TryWithResourcesStatement: {
      kind: "try",
      label: "try with resources",
      keyword: "try",
      describe:
        "try with ${resources.length|resource|resources}: ${body.describe}[?handlers:, ${handlers.length|handler|handlers}]",
      slots: [
        { ...list("resources", ["ResourceSpecification"]), required: true },
        one("body", ["Block#0"]),
        list("handlers", "*"),
      ],
    },
    Resource: {
      kind: "variable",
      label: "resource",
      describe: "resource ${name}[?value:, set to ${value}]",
      slots: [
        { ...list("type", typeTakes), required: true },
        one("name", ["Definition", "#0"]),
        {
          ...list("value", ["@after:AssignOp"]),
          before: " = ",
          required: true,
        },
      ],
    },
    CatchClause: {
      kind: "catch",
      label: "catch",
      keyword: "catch",
      describe: "catch ${type} ${name}: ${body.describe}",
      slots: [
        list("modifiers", ["Modifiers"]),
        one("type", ["CatchType"]),
        one("name", ["Definition"]),
        one("body", ["Block"]),
      ],
    },
    FinallyClause: {
      kind: "finally",
      label: "finally",
      keyword: "finally",
      describe: "finally: ${body.describe}",
      slots: [one("body", ["Block"])],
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
    InstanceofExpression: {
      kind: "instanceof",
      label: "type test",
      describe: "${value} instance of ${type}",
      slots: [
        one("value", ["#0"]),
        {
          ...one("type", [...typeTakes, "TypePattern"]),
          before: " instanceof ",
        },
      ],
    },
    CastExpression: {
      kind: "cast",
      label: "cast",
      describe: "${value} cast to ${type}",
      slots: [one("type", ["#0"]), one("value", ["#1"])],
    },
    ParenthesizedExpression: {
      kind: "paren",
      label: "parentheses",
      describe: "${parts.spaced} in parentheses",
      slots: [{ ...list("parts", "*"), required: true }],
    },
    LambdaExpression: {
      kind: "lambda",
      label: "lambda",
      describe:
        "lambda with ${params.length|parameter|parameters}: ${body.describe}",
      slots: [
        {
          ...list("params", [
            "FormalParameter",
            "SpreadParameter",
            "Definition",
          ]),
          required: bareParameter("->"),
        },
        { ...one("body", []), take: "*", before: " -> " },
      ],
    },
    MethodInvocation: {
      kind: "call",
      label: "method call",
      describe:
        "call to ${method}[?object: on ${object}] with ${args.length|argument|arguments}",
      shows: ["."],
      slots: [
        { ...list("object", ["@before:MethodName"]), after: "." },
        list("types", ["TypeArguments"]),
        one("method", ["MethodName"]),
        list("args", ["ArgumentList"]),
      ],
    },
    MethodReference: {
      kind: "reference",
      label: "method reference",
      describe: "method reference ${name} of ${object}",
      slots: [one("object", ["#0"]), { ...list("name", "*"), required: true }],
    },
    // (the `new` of `A::new`)
    ConstructorName: { ...leaf("literal", "constructor"), dataType: "symbol" },
    FieldAccess: {
      kind: "member",
      label: "field access",
      describe: "${field} of ${object}",
      slots: [one("object", ["#0"]), { ...one("field", ["#1"]), before: "." }],
    },
    ArrayAccess: {
      kind: "index",
      label: "array element",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), one("index", ["#1"])],
    },
    ObjectCreationExpression: {
      kind: "new",
      label: "new object",
      keyword: "new",
      describe: "new ${type} with ${args.length|argument|arguments}",
      slots: [
        type(),
        list("args", ["ArgumentList"]),
        list("body", ["ClassBody"]),
      ],
    },
    // (`a.new C()`: an object of a class inside that of `a`)
    InnerCreationExpression: {
      kind: "new",
      label: "new object",
      describe:
        "new ${type} of ${outer} with ${args.length|argument|arguments}",
      slots: [
        one("outer", ["#0"]),
        { ...type(), before: ".new " },
        list("args", ["ArgumentList"]),
        list("body", ["ClassBody"]),
      ],
    },
    ArrayCreationExpression: {
      kind: "new",
      label: "new array",
      keyword: "new",
      describe:
        "new array of ${type}[?dims:, ${dims.describe}][?init:, ${init.describe}]",
      slots: [
        type(),
        { ...list("dims", ["Dimension"]), required: arraySizes },
        list("init", ["ArrayInitializer"]),
      ],
    },
    Dimension: {
      kind: "dimension",
      label: "array dimension",
      describe: "[?size:size ${size}]",
      slots: [list("size", "*")],
    },
    ArrayInitializer: {
      kind: "array",
      label: "array",
      describe: "array of ${elements.length|item|items}",
      slots: [list("elements", "*")],
    },
  },
  // (drawn as their text: no AP class writes them)
  opaque: [
    "RecordDeclaration",
    "AnnotationTypeDeclaration",
    "ModuleDeclaration",
  ],
  lineComment: "//",
  separators: {
    params: ", ",
    args: ", ",
    elements: ", ",
    constants: ", ",
    types: ", ",
    values: ", ",
    vars: ", ",
    modifiers: " ",
    resources: "; ",
    parts: "; ",
    roots: "\n",
  },
  emptyChange,
  kindOf: (n: SyntaxNode, text: string) => {
    switch (n.name) {
      case "PrimitiveType":
      case "TypeName":
      case "ScopedTypeName":
        return typeFamily(text.slice(n.from, n.to));
      // (the parentheses of `if (x)` are the statement's own: the condition is the block in the slot)
      case "ParenthesizedExpression":
        return n.parent &&
          /^(If|While|Do|Switch|Synchronized)Statement$/.test(n.parent.name) &&
          n.parent.getChild("ParenthesizedExpression")?.from === n.from
          ? "Condition"
          : undefined;
      case "new":
        return n.parent?.name === "MethodReference"
          ? "ConstructorName"
          : undefined;
      case "ObjectCreationExpression":
        return n.firstChild?.name === "new"
          ? undefined
          : "InnerCreationExpression";
      case "SwitchLabel":
        return n.firstChild?.name === "default" ? "DefaultLabel" : "CaseLabel";
      case "MethodDeclaration":
        return n.getChild("Block") ? undefined : "MethodSignature";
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
    const line = lineSeparator(" ")(slot, text);
    if (line !== undefined) return line;
    // (the constants of an enum each start a line when the first does)
    if (slot.name === "constants" && slot.nodes.length) {
      const at = slot.nodes[0].from;
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      if (!before.trim()) return ",\n" + before;
    }
    return undefined;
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
      text: "public static ${type|int} ${name|run}(int ${param|x}) {\n    ${body};\n}",
      kind: "method",
      stmt: true,
    },
    class: {
      text: "public class ${name|Main} {\n    private int ${field|x};\n}",
      kind: "type-definition",
      stmt: true,
    },
    call: { text: "${method|run}(${arg})", kind: "call" },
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
    "for-each": {
      text: "for (${type|int} ${item|x} : ${items}) {\n    ${body};\n}",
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
      text: "System.out.println(${value});",
      kind: "statement",
      stmt: true,
    },
    new: { text: "new ${type|Object}()", kind: "new" },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
  },
};
export { parser as javaParser };
export const java = lezerLanguage(parser as never, javaTable);

export { javaEs } from "./spanish";
