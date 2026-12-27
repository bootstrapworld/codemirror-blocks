// Rust blocks from @lezer/rust. Raw trees: spec/constructs.test.ts.
import { parser } from "@lezer/rust";
import type { SyntaxNode } from "@lezer/common";
import rustCss from "./rust.css";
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
} from "@bootstrapworld/cm6-blocks";
import { punctuationChanges } from "./punctuation";

// (a type is one block, read and edited as its text, as a pattern is)
const typeNodes = [
  "TypeIdentifier",
  "ScopedTypeIdentifier",
  "GenericType",
  "FunctionType",
  "ReferenceType",
  "PointerType",
  "TupleType",
  "UnitType",
  "ArrayType",
  "EmptyType",
  "DynamicType",
  "AbstractType",
  "BoundedType",
  "SelfType",
  "MetaType",
];
/**
 * The type families (the colour of a pin in the stylesheet): a type block carries the family as its text's class (`blocks-literal-int`, ...).
 * The families are rows of their own (`TypeInt`, ...), picked by `kindOf` from the node and its text, so that the stylesheet can tell
 * `i32` from `String` without reading text. They take the places of the type nodes (`typeNodes`).
 */
export const typeFamilies: Record<string, string> = {
  TypeInt: "int",
  TypeFloat: "float",
  TypeString: "string",
  TypeBool: "bool",
  TypeCollection: "collection",
  TypeRef: "ref",
  TypeRefMut: "refmut",
  TypeUser: "user",
  TypeResult: "result",
  TypeOption: "option",
};
const typeFamilyNodes = Object.keys(typeFamilies);
/** the nodes a slot for a type takes: the parser's, and the family rows that stand in for them */
const typeTakes = [...typeNodes, ...typeFamilyNodes];
/** the family row (a key of `typeFamilies`) of a type: `i32` is `TypeInt`, `Vec<T>` `TypeCollection`, `&mut T` `TypeRefMut` */
function typeFamily(name: string, text: string): string {
  switch (name) {
    case "ReferenceType":
      return /^&\s*(?:'\w+\s+)?mut\b/.test(text) ? "TypeRefMut" : "TypeRef";
    case "PointerType":
      return "TypeRef";
    case "ArrayType":
    case "TupleType":
      return "TypeCollection";
    case "UnitType":
    case "EmptyType":
      return "TypeUser";
    case "GenericType": {
      const head = /^[\w:]*?(\w+)\s*</.exec(text)?.[1] ?? "";
      if (head === "Result") return "TypeResult";
      if (head === "Option") return "TypeOption";
      if (
        /^(Vec|VecDeque|HashMap|HashSet|BTreeMap|BTreeSet|BinaryHeap|LinkedList)$/.test(
          head
        )
      )
        return "TypeCollection";
      if (/^(Box|Rc|Arc|RefCell|Cell|Mutex|RwLock|Cow)$/.test(head))
        return "TypeRef";
      return "TypeUser";
    }
    default:
      if (/^(?:[iu](?:8|16|32|64|128|size))$/.test(text)) return "TypeInt";
      if (/^f(?:32|64)$/.test(text)) return "TypeFloat";
      if (/^(?:String|str|char)$/.test(text)) return "TypeString";
      if (text === "bool") return "TypeBool";
      if (/(?:^|::)\w*Error$/.test(text)) return "TypeResult";
      return "TypeUser";
  }
}
const patternNodes = [
  "_",
  "TuplePattern",
  "StructPattern",
  "SlicePattern",
  "CapturedPattern",
  "ReferencePattern",
  "RefPattern",
  "MutPattern",
  "RangePattern",
  "OrPattern",
  "MacroPattern",
  "LiteralPattern",
  "SelfPattern",
  "MetaPattern",
];

/** `fn`, with its parts; a function with no body (in a trait) has none */
const fn = (body: boolean): BlockRow => ({
  kind: "function",
  label: body ? "function" : "function signature",
  describe: `${body ? "function" : "function signature"} \${name} with \${params.length|parameter|parameters}[?ret:, returning \${ret}]`,
  keyword: "fn",
  modifiers: ["Vis", "default", "const", "async", "unsafe", "ExternModifier"],
  slots: [
    one("name", ["BoundIdentifier"]),
    { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
    list("params", ["ParamList"]),
    { ...list("ret", typeTakes), before: " -> " },
    {
      ...list("where", ["WhereClause"]),
      before: " ",
      first: afterWord("where"),
    },
    ...(body ? [one("body", ["Block"])] : []),
  ],
});

const letRow = (
  keyword: string,
  label: string,
  other = false,
  typed = true
): BlockRow => ({
  kind: "let",
  label,
  keyword,
  describe: `${label} \${pattern}${typed ? "[?type:, a ${type}]" : ""}[?value:, set to \${value}]${other ? ", else ${else.describe}" : ""}`,
  slots: [
    one("pattern", ["#0"]),
    ...(typed ? [{ ...list("type", typeTakes), before: ": " }] : []),
    // (a `let` with a pattern and no value is `let x;`; one with an `else`, or that of an `if let`, has to have a value)
    {
      ...list("value", ["@after:="]),
      before: " = ",
      required: other || !typed,
    },
    ...(other ? [one("else", ["Block"])] : []),
  ],
});

/** `const` and `static` */
const constant = (keyword: string, label: string): BlockRow => ({
  kind: "const",
  label,
  keyword,
  modifiers: ["Vis"],
  describe: `${label} \${name}, a \${type}[?value:, set to \${value}]`,
  slots: [
    one("name", ["BoundIdentifier", "_"]),
    { ...one("type", typeTakes), before: ": " },
    { ...list("value", ["@after:="]), before: " = " },
  ],
});

/** a keyword and a body: `unsafe { }`, `loop { }` */
const keyworded = (keyword: string, label: string): BlockRow => ({
  kind: "block-expression",
  label,
  keyword,
  describe: `${label}: \${body.describe}`,
  slots: [one("body", ["Block"])],
});

const items = (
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

/** a `struct` or `union` with named fields (`body`), or without: a unit or tuple struct */
const adt = (keyword: string, label: string, body: boolean): BlockRow => ({
  kind: "type-definition",
  label,
  keyword,
  modifiers: ["Vis"],
  describe:
    `${label} \${name}` +
    (body ? " with ${fields.describe}" : "[?tuple: with ${tuple}]"),
  slots: [
    one("name", ["TypeIdentifier"]),
    { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
    ...(body ? [] : [list("tuple", ["OrderedFieldDeclarationList"])]),
    {
      ...list("where", ["WhereClause"]),
      before: " ",
      first: afterWord("where"),
    },
    ...(body ? [one("fields", ["FieldDeclarationList"])] : []),
  ],
});

/** a label, with its `'` */
const quoted = (label: string): string => label.replace(/^'?/, "'");
/** the label before a loop: its `:` comes and goes with it */
const loopLabel = { ...list("label", ["LoopLabel"]), after: ":" };
/** the label after `break` or `continue` */
const jumpLabel = (take: string[] | "*") => ({
  ...list("label", take),
  first: (label: string) => ` ${quoted(label)}`,
});

/** is the sign of the range `n` a `..=`? (The parser has no node for it between two values.) */
function isInclusive(n: SyntaxNode, text: string): boolean {
  let at = n.from;
  for (let c = n.firstChild; ; c = c.nextSibling) {
    if (c?.name === "..=" || text.slice(at, c?.from ?? n.to).includes("..="))
      return true;
    if (!c) return false;
    at = c.to;
  }
}

export const rustTable: BlockTable = {
  lang: "rust",
  syntax: {
    // (`'` is not a quote: it starts a lifetime as often as a character)
    pairs: { quotes: '"' },
    blockComment: ["/*", "*/"],
    strings: '"',
    multiline: '"',
    stringPrefix: /[brc]/,
  },
  adjustChanges: punctuationChanges,
  css: statementsCss + rustCss,
  nodes: {
    Integer: { ...leaf("literal", "number"), dataType: "number" },
    Float: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    RawString: { ...leaf("literal", "string"), dataType: "string" },
    Char: { ...leaf("literal", "character"), dataType: "character" },
    Boolean: { ...leaf("literal", "boolean"), dataType: "boolean" },
    Identifier: { ...leaf("literal", "name"), dataType: "symbol" },
    BoundIdentifier: { ...leaf("literal", "name"), dataType: "symbol" },
    FieldIdentifier: { ...leaf("literal", "field name"), dataType: "symbol" },
    ScopedIdentifier: { ...leaf("literal", "path"), dataType: "symbol" },
    self: { ...leaf("literal", "self"), dataType: "symbol" },
    UnitExpression: { ...leaf("literal", "unit"), dataType: "other" },
    Lifetime: leaf("literal", "lifetime"),
    LoopLabel: leaf("literal", "loop label"),
    ...rows(typeNodes, leaf("type", "type")),
    ...Object.fromEntries(
      Object.entries(typeFamilies).map(([k, family]) => [
        k,
        { ...leaf("type", "type"), dataType: family },
      ])
    ),
    SelfRef: { ...leaf("parameter", "self parameter"), dataType: "ref" },
    SelfRefMut: { ...leaf("parameter", "self parameter"), dataType: "refmut" },
    ...rows(patternNodes, leaf("pattern", "pattern")),
    // (the last row of a match: its class lets the stylesheet draw it as the row that takes what is left)
    _: { ...leaf("pattern", "pattern"), dataType: "wild" },
    TypeArgList: leaf("type", "type arguments"),
    TypeParamList: leaf("type", "type parameters"),
    TraitBounds: leaf("type", "trait bounds"),
    WhereClause: leaf("type", "where clause"),
    OrderedFieldDeclarationList: leaf("type", "tuple fields"),
    UseList: leaf("path", "names"),
    ScopedUseList: leaf("path", "names"),
    UseWildcard: leaf("path", "everything"),
    UseAsClause: leaf("path", "renamed name"),
    Attribute: leaf("attribute", "attribute"),
    InnerAttribute: leaf("attribute", "attribute"),
    ArithOp: leaf("operator", "operator"),
    CompareOp: leaf("operator", "operator"),
    LogicOp: leaf("operator", "operator"),
    BitOp: leaf("operator", "operator"),
    DerefOp: leaf("operator", "operator"),
    UpdateOp: leaf("operator", "operator"),
    "..": leaf("operator", "range"),
    "..=": leaf("operator", "inclusive range"),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    // (a modifier is drawn as a word before the keyword, and is not a block of its own: no slot takes it)
    Vis: leaf("keyword", "visibility"),
    ExternModifier: leaf("keyword", "external"),

    Block: {
      kind: "block",
      label: "block",
      describe: "${body.length|statement|statements}",
      slots: [list("body", "*")],
      blank: "{ }",
    },
    ExpressionStatement: {
      kind: "statement",
      label: "statement",
      describe: "${expr.describe}",
      slots: [one("expr", ["#0"])],
    },
    LetDeclaration: letRow("let", "let"),
    LetMut: letRow("let mut", "mutable let"),
    LetElse: letRow("let", "let-else", true),
    // (`if let P = v`: a test has no type)
    LetCondition: letRow("let", "let", false, false),
    ConstItem: constant("const", "constant"),
    StaticItem: constant("static", "static"),
    StaticMut: constant("static mut", "mutable static"),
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
        { ...one("op", ["ArithOp", "LogicOp", "DerefOp"]), blank: "" },
        one("value", ["#1"]),
      ],
    },
    ReferenceExpression: {
      kind: "reference",
      label: "reference",
      keyword: "&",
      describe: "reference to ${value}",
      slots: [one("value", ["#0"])],
    },
    MutReference: {
      kind: "reference",
      label: "mutable reference",
      keyword: "&mut",
      describe: "mutable reference to ${value}",
      slots: [one("value", ["#0"])],
    },
    TryExpression: {
      kind: "try",
      label: "try",
      describe: "try ${value}",
      slots: [one("value", ["#0"])],
    },
    AwaitExpression: {
      kind: "await",
      label: "await",
      describe: "await ${value}",
      // (the stylesheet draws the `.await`)
      quiet: ["await"],
      slots: [one("value", ["#0"])],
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
    UpdateAssignment: {
      kind: "assign",
      label: "update",
      describe: "${target} ${op} ${value}",
      slots: [
        one("target", ["#0"]),
        { ...one("op", ["UpdateOp"]), blank: "=" },
        one("value", ["#2"]),
      ],
    },
    TypeCastExpression: {
      kind: "cast",
      label: "cast",
      describe: "${value} as ${type}",
      slots: [
        one("value", ["#0"]),
        { ...one("type", typeTakes), before: " as " },
      ],
    },
    ReturnExpression: {
      kind: "return",
      label: "return",
      keyword: "return",
      describe: "return[?value: ${value}]",
      slots: [{ ...list("value", "*"), first: afterSpace }],
    },
    BreakExpression: {
      kind: "jump",
      label: "break",
      keyword: "break",
      describe: "break[?label: ${label}][?value: with ${value}]",
      slots: [
        jumpLabel(["LoopLabel"]),
        { ...list("value", "*"), first: afterSpace },
      ],
    },
    ContinueExpression: {
      kind: "jump",
      label: "continue",
      keyword: "continue",
      describe: "continue[?label: ${label}]",
      slots: [jumpLabel("*")],
    },
    ParenthesizedExpression: {
      kind: "paren",
      label: "parentheses",
      describe: "${parts.spaced} in parentheses",
      slots: [list("parts", "*")],
    },
    TupleExpression: {
      kind: "tuple",
      label: "tuple",
      describe: "tuple of ${items.length|item|items}",
      slots: [list("items", "*")],
    },
    ArrayExpression: {
      kind: "array",
      label: "array",
      describe: "array of ${elements.length|item|items}",
      slots: [list("elements", "*")],
    },
    ArrayRepeat: {
      kind: "array",
      label: "repeated array",
      describe: "array of ${value}, ${count} times",
      slots: [one("value", ["#0"]), { ...one("count", ["#1"]), before: "; " }],
    },
    RangeExpression: {
      kind: "range",
      label: "range",
      describe: "range ${parts.spaced}",
      shows: [".."],
      slots: [{ ...list("parts", "*"), required: true, operands: "optional" }],
    },
    // (`0..=3`: the 3 is in it)
    InclusiveRange: {
      kind: "range",
      label: "inclusive range",
      describe: "inclusive range ${parts.spaced}",
      shows: ["..="],
      slots: [{ ...list("parts", "*"), required: true, operands: "optional" }],
    },
    CallExpression: {
      kind: "call",
      label: "call",
      describe: "call to ${func} with ${args.length|argument|arguments}",
      slots: [one("func", ["#0"]), list("args", ["ArgList"])],
    },
    GenericFunction: {
      kind: "generic",
      label: "generic function",
      describe: "${func} of ${types}",
      slots: [
        one("func", ["#0"]),
        { ...one("types", ["TypeArgList"]), before: "::" },
      ],
    },
    MacroInvocation: {
      kind: "macro",
      label: "macro call",
      describe: "macro ${name} with ${args.describe}",
      slots: [
        one("name", ["#0"]),
        {
          ...one("args", [
            "ParenthesizedTokens",
            "BracketedTokens",
            "BracedTokens",
          ]),
          blank: "()",
        },
      ],
    },
    ...rows(["ParenthesizedTokens", "BracketedTokens", "BracedTokens"], {
      kind: "macro-arguments",
      label: "macro arguments",
      describe: "${args.length|argument|arguments}",
      chunks: {
        delims: ["(", ")", "[", "]", "{", "}", ","],
        row: "MacroArgument",
      },
      slots: [list("args", "*")],
    }),
    MacroArgument: leaf("literal", "macro argument"),
    FieldExpression: {
      kind: "member",
      label: "field",
      describe: "${field} of ${object}",
      slots: [one("object", ["#0"]), { ...one("field", ["#1"]), before: "." }],
    },
    IndexExpression: {
      kind: "index",
      label: "index",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), one("index", ["#1"])],
    },
    StructExpression: {
      kind: "struct-value",
      label: "struct value",
      describe: "${name} with ${fields.describe}",
      slots: [one("name", ["#0"]), one("fields", ["FieldInitializerList"])],
    },
    FieldInitializerList: items("items", "field values", "field", "fields"),
    FieldInitializer: {
      kind: "field-value",
      label: "field value",
      describe: "${name} set to ${value}",
      slots: [one("name", ["#0"]), { ...one("value", ["#1"]), before: ": " }],
    },
    ShorthandFieldInitializer: {
      ...leaf("literal", "field value"),
      dataType: "symbol",
    },
    BaseFieldInitializer: leaf("literal", "remaining fields"),
    ClosureExpression: {
      kind: "closure",
      label: "closure",
      modifiers: ["move", "async"],
      describe:
        "closure with ${params.length|parameter|parameters}: ${body.describe}",
      slots: [
        list("params", ["ParamList"]),
        // (a closure that says what it returns has to have a body in braces)
        { ...list("ret", typeTakes), before: " -> ", first: false },
        { name: "body", kind: "one", take: "*" },
      ],
    },
    Parameter: {
      kind: "parameter",
      label: "parameter",
      modifiers: ["mut"],
      describe: "parameter ${name}[?type:, a ${type}]",
      slots: [
        one("name", ["#0"]),
        { ...list("type", typeTakes), before: ": ", required: true },
      ],
    },
    SelfParameter: { ...leaf("parameter", "self parameter"), dataType: "user" },
    VariadicParameter: leaf("parameter", "variadic parameter"),

    IfExpression: {
      kind: "if",
      label: "if",
      keyword: "if",
      describe: "if ${test}[?else:, with an else]",
      slots: [
        one("test", ["#0"]),
        one("then", ["Block#0"]),
        {
          ...list("else", ["@after:else"]),
          before: " else ",
          first: afterElse(),
        },
      ],
    },
    LetChain: leaf("operator", "condition chain"),
    MatchExpression: {
      kind: "match",
      label: "match",
      keyword: "match",
      describe: "match ${value}: ${arms.describe}",
      slots: [one("value", ["#0"]), one("arms", ["MatchBlock"])],
    },
    MatchBlock: items("arms", "match arms", "arm", "arms"),
    MatchArm: {
      kind: "arm",
      label: "match arm",
      describe:
        "when ${pattern}[?guard:, ${guard.describe}], ${value.describe}",
      slots: [
        list("attributes", ["Attribute"]),
        one("pattern", ["@before:=>"]),
        { ...list("guard", ["Guard"]), first: afterWord("if") },
        { ...one("value", ["@after:=>"]), before: " => " },
      ],
    },
    Guard: {
      kind: "guard",
      label: "guard",
      keyword: "if",
      describe: "if ${test}",
      slots: [one("test", ["#0"])],
    },
    WhileExpression: {
      kind: "while",
      label: "while",
      keyword: "while",
      describe: "while ${test}",
      slots: [loopLabel, one("test", ["#0", "#1"]), one("body", ["Block"])],
    },
    LoopExpression: {
      kind: "loop",
      label: "loop",
      keyword: "loop",
      describe: "loop: ${body.describe}",
      slots: [loopLabel, one("body", ["Block"])],
    },
    ForExpression: {
      kind: "for",
      label: "for-in loop",
      keyword: "for",
      describe: "for each ${var} in ${iterable}: ${body.describe}",
      slots: [
        loopLabel,
        one("var", ["@before:in"]),
        { ...one("iterable", ["@after:in"]), before: " in " },
        one("body", ["Block"]),
      ],
    },
    UnsafeBlock: keyworded("unsafe", "unsafe block"),
    AsyncBlock: keyworded("async", "async block"),
    ConstBlock: keyworded("const", "constant block"),
    TryBlock: keyworded("try", "try block"),
    LabeledBlock: {
      kind: "block-expression",
      label: "labeled block",
      describe: "block ${label}: ${body.describe}",
      slots: [one("label", ["LoopLabel"]), one("body", ["Block"])],
    },

    FunctionItem: fn(true),
    FunctionSignature: fn(false),
    StructItem: adt("struct", "struct", true),
    UnitStruct: adt("struct", "struct", false),
    UnionItem: adt("union", "union", true),
    FieldDeclarationList: items("fields", "fields", "field", "fields"),
    FieldDeclaration: {
      kind: "field",
      label: "field",
      modifiers: ["Vis"],
      describe: "field ${name}, a ${type}",
      slots: [
        one("name", ["FieldIdentifier"]),
        { ...one("type", typeTakes), before: ": " },
      ],
    },
    EnumItem: {
      kind: "type-definition",
      label: "enum",
      keyword: "enum",
      modifiers: ["Vis"],
      describe: "enum ${name} with ${variants.describe}",
      slots: [
        one("name", ["TypeIdentifier"]),
        { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
        {
          ...list("where", ["WhereClause"]),
          before: " ",
          first: afterWord("where"),
        },
        one("variants", ["EnumVariantList"]),
      ],
    },
    EnumVariantList: items("variants", "variants", "variant", "variants"),
    EnumVariant: {
      kind: "variant",
      label: "variant",
      describe: "variant ${name}[?data: of ${data}][?value:, set to ${value}]",
      slots: [
        one("name", ["#0"]),
        list("data", ["OrderedFieldDeclarationList", "FieldDeclarationList"]),
        { ...list("value", ["@after:="]), before: " = " },
      ],
    },
    ImplItem: {
      kind: "impl",
      label: "implementation",
      keyword: "impl",
      modifiers: ["unsafe"],
      describe: "implementation of ${type}: ${body.describe}",
      slots: [
        { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
        one("type", typeTakes),
        {
          ...list("where", ["WhereClause"]),
          before: " ",
          first: afterWord("where"),
        },
        one("body", ["DeclarationList"]),
      ],
    },
    TraitImpl: {
      kind: "impl",
      label: "trait implementation",
      keyword: "impl",
      modifiers: ["unsafe"],
      describe:
        "implementation of [?words:not ]${trait} for ${type}: ${body.describe}",
      // (`impl !Send for T`)
      shows: ["!"],
      slots: [
        { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
        one("trait", ["@before:for"]),
        { ...one("type", ["@after:for"]), before: " for " },
        {
          ...list("where", ["WhereClause"]),
          before: " ",
          first: afterWord("where"),
        },
        one("body", ["DeclarationList"]),
      ],
    },
    TraitItem: {
      kind: "trait",
      label: "trait",
      keyword: "trait",
      modifiers: ["Vis", "unsafe"],
      describe: "trait ${name}: ${body.describe}",
      slots: [
        one("name", ["TypeIdentifier"]),
        { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
        list("bounds", ["TraitBounds"]),
        {
          ...list("where", ["WhereClause"]),
          before: " ",
          first: afterWord("where"),
        },
        one("body", ["DeclarationList"]),
      ],
    },
    DeclarationList: {
      kind: "block",
      label: "declarations",
      describe: "${body.length|declaration|declarations}",
      slots: [list("body", "*")],
      blank: "{ }",
    },
    ModItem: {
      kind: "module",
      label: "module",
      keyword: "mod",
      modifiers: ["Vis"],
      describe: "module ${name}: ${body.describe}",
      slots: [
        one("name", ["BoundIdentifier"]),
        one("body", ["DeclarationList"]),
      ],
    },
    ModDeclaration: {
      kind: "module",
      label: "module declaration",
      keyword: "mod",
      modifiers: ["Vis"],
      describe: "module ${name}",
      slots: [one("name", ["BoundIdentifier"])],
    },
    ForeignModItem: {
      kind: "module",
      label: "external block",
      keyword: "extern",
      modifiers: ["Vis"],
      describe: "external block: ${body.describe}",
      slots: [list("abi", ["String"]), one("body", ["DeclarationList"])],
    },
    TypeItem: {
      kind: "type-alias",
      label: "type alias",
      keyword: "type",
      modifiers: ["Vis"],
      describe: "type ${name}[?type: set to ${type}]",
      slots: [
        one("name", ["#0"]),
        { ...list("generics", ["TypeParamList"]), first: between("<", ">") },
        { ...list("type", ["@after:="]), before: " = " },
        {
          ...list("where", ["WhereClause"]),
          before: " ",
          first: afterWord("where"),
        },
      ],
    },
    AssociatedType: {
      kind: "type-alias",
      label: "associated type",
      keyword: "type",
      describe: "associated type ${name}",
      slots: [one("name", ["#0"]), list("rest", "*")],
    },
    UseDeclaration: {
      kind: "import",
      label: "use",
      keyword: "use",
      modifiers: ["Vis"],
      describe: "use ${path}",
      slots: [
        {
          ...list("path", [
            "Identifier",
            "BoundIdentifier",
            "ScopedIdentifier",
            "UseList",
            "ScopedUseList",
            "UseWildcard",
            "UseAsClause",
          ]),
          required: true,
        },
      ],
    },
    ExternCrateDeclaration: {
      kind: "import",
      label: "external crate",
      keyword: "extern crate",
      modifiers: ["Vis"],
      describe: "external crate ${name}[?alias: as ${alias}]",
      slots: [
        one("name", ["#0"]),
        { ...list("alias", ["@after:as"]), before: " as " },
      ],
    },
    AttributeItem: {
      kind: "attributed",
      label: "attributed item",
      describe:
        "${item.describe}, with ${attributes.length|attribute|attributes}",
      slots: [
        list("attributes", ["Attribute"]),
        { name: "item", kind: "one", take: "*", blank: "struct ___;" },
      ],
    },
  },
  // (read as their text: macro definitions have a language of their own)
  opaque: ["MacroDefinition", "DeclarativeMacroItem", "Shebang"],
  lineComment: "//",
  // (the label of a loop is before it, with its signs: `'a: loop {}`)
  emptyChange: (slot, _text, snippet) => {
    const { from, kind } = slot.owner;
    return slot.name === "label" && /^(for|while|loop)$/.test(kind)
      ? { from, to: from, insert: quoted(snippet).replace(/:?$/, ": ") }
      : undefined;
  },
  separators: {
    params: ", ",
    args: ", ",
    items: ", ",
    elements: ", ",
    fields: ", ",
    variants: ", ",
    arms: " ",
    roots: "\n",
  },
  // eslint-disable-next-line complexity -- flat: one case per node type
  kindOf: (n: SyntaxNode, text: string) => {
    switch (n.name) {
      case "TypeIdentifier":
        // (the name a struct, enum, union or trait is given is not a type in a pin: its slot takes `TypeIdentifier`)
        return /^(?:StructItem|UnionItem|EnumItem|TraitItem)$/.test(
          n.parent?.name ?? ""
        )
          ? undefined
          : typeFamily(n.name, text.slice(n.from, n.to));
      case "ScopedTypeIdentifier":
      case "GenericType":
      case "ReferenceType":
      case "PointerType":
      case "ArrayType":
      case "TupleType":
      case "UnitType":
      case "EmptyType":
        return typeFamily(n.name, text.slice(n.from, n.to));
      case "SelfParameter": {
        const t = text.slice(n.from, n.to);
        return /^&/.test(t)
          ? /\bmut\b/.test(t)
            ? "SelfRefMut"
            : "SelfRef"
          : undefined;
      }
      // (a statement with no `;` is what it holds: a block's last value, or an `if`, `match` or loop. Only when that is ONE thing: a
      // top-level node that is looked through must not make two blocks, an error and what follows it)
      case "ExpressionStatement":
        return n.firstChild &&
          !n.firstChild.nextSibling &&
          !n.firstChild.type.isError
          ? "TailStatement"
          : undefined;
      case "LetDeclaration":
        return n.getChild("else")
          ? "LetElse"
          : n.getChild("mut")
            ? "LetMut"
            : /^(Block|SourceFile)$/.test(n.parent?.name ?? "Block")
              ? undefined
              : "LetCondition";
      case "StaticItem":
        return n.getChild("mut") ? "StaticMut" : undefined;
      case "RangeExpression":
        return isInclusive(n, text) ? "InclusiveRange" : undefined;
      case "ReferenceExpression":
        return n.getChild("mut") ? "MutReference" : undefined;
      case "AssignmentExpression":
        return n.getChild("UpdateOp") ? "UpdateAssignment" : undefined;
      case "ArrayExpression":
        return n.getChild(";") ? "ArrayRepeat" : undefined;
      case "FunctionItem":
        return n.getChild("Block") ? undefined : "FunctionSignature";
      case "StructItem":
        return n.getChild("FieldDeclarationList") ? undefined : "UnitStruct";
      case "ModItem":
        return n.getChild("DeclarationList") ? undefined : "ModDeclaration";
      case "ImplItem":
        return n.getChild("for") ? "TraitImpl" : undefined;
      default:
        return undefined;
    }
  },
  separatorFor: (slot, text) => {
    const line = lineSeparator(" ")(slot, text);
    if (line !== undefined) return line;
    // (the arms of a match and the fields of a type each start a line when the first does; an arm carries its own `,`)
    if (/^(arms|fields|variants|items)$/.test(slot.name) && slot.nodes.length) {
      const at = slot.nodes[0].from;
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      if (!before.trim())
        return slot.name === "arms" ? "\n" + before : ",\n" + before;
    }
    return undefined;
  },
  statementSlots: ["body", "roots"],
  statementSuffix: ";",
  templates: {
    variable: { text: "let ${name|x} = ${value};", kind: "let", stmt: true },
    function: {
      text: "fn ${name|run}(${param|x}: ${type|i32}) {\n    ${body}\n}",
      kind: "function",
      stmt: true,
    },
    call: { text: "${func}(${arg})", kind: "call" },
    "if-else": {
      text: "if ${test} {\n    ${then}\n} else {\n    ${else}\n}",
      kind: "if",
      stmt: true,
    },
    while: {
      text: "while ${test} {\n    ${body}\n}",
      kind: "while",
      stmt: true,
    },
    for: {
      text: "for ${item|x} in ${items} {\n    ${body}\n}",
      kind: "for",
      stmt: true,
    },
    match: {
      text: "match ${value} {\n    ${pattern|_} => ${result},\n}",
      kind: "match",
      stmt: true,
    },
    struct: {
      text: "struct ${name|Point} {\n    ${field|x}: ${type|i32},\n}",
      kind: "type-definition",
      stmt: true,
    },
    return: { text: "return ${value};", kind: "statement", stmt: true },
    print: { text: 'println!("{}", ${value});', kind: "macro", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    array: { text: "[${a}, ${b}]", kind: "array" },
  },
};
export { parser as rustParser };
export const rust = lezerLanguage(parser as never, rustTable);

export { rustEs } from "./spanish";
export { punctuationChanges } from "./punctuation";
