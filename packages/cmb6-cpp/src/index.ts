// C++ blocks from @lezer/cpp. Raw trees: spec/constructs.test.ts.
import { parser } from "@lezer/cpp";
import type { SyntaxNode } from "@lezer/common";
import cppCss from "./cpp.css";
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
  between,
} from "@bootstrapworld/cm6-blocks";
import { cppChanges } from "./changes";

// (a type is one block, read and edited as its text)
const typeNodes = [
  "PrimitiveType",
  "TypeIdentifier",
  "ScopedTypeIdentifier",
  "TemplateType",
  "SizedTypeSpecifier",
  "auto",
  "Decltype",
  "DependentType",
  "PlaceholderTypeSpecifier",
  "TypeDescriptor",
  "TypeRef",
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
  // (`std::string` is `string`)
  const name = type.replace(/^(?:::)?std::/, "").replace(/\s+/g, " ");
  if (name === "bool") return "TypeBool";
  // (`char` is a character; `signed char` and `unsigned char` are small numbers)
  if (
    /^(?:char|wchar_t|char(?:8|16|32)_t|(?:w|u8|u16|u32)?string(?:_view)?)$/.test(
      name
    )
  )
    return "TypeString";
  if (
    /^(?:(?:signed|unsigned|short|long) ?)*(?:int|char|float|double)?$/.test(
      name
    ) ||
    /^(?:u?int(?:_fast|_least)?(?:8|16|32|64)_t|u?int(?:max|ptr)_t|s?size_t|ptrdiff_t)$/.test(
      name
    )
  )
    return "TypeNumber";
  return undefined;
}
/** is a type a statement of its own (`struct A;`), and not a part of one? */
const isStatement = (type: SyntaxNode): boolean =>
  /^(Program|CompoundStatement)$/.test(type.parent?.name ?? "");
const nameNodes = [
  "Identifier",
  "FieldIdentifier",
  "ScopedIdentifier",
  "ScopedFieldIdentifier",
  "DestructorName",
  "OperatorName",
  "OperatorCast",
  "TemplateFunction",
];
// (`*p`, `&r` and `a[10]` are the name as it is declared: one block each)
const declarators = [
  "PointerDeclarator",
  "ReferenceDeclarator",
  "ArrayDeclarator",
  "StructuredBindingDeclarator",
  "ParenthesizedDeclarator",
  "VariadicDeclarator",
];

const ifRow: BlockRow = {
  kind: "if",
  label: "if",
  keyword: "if",
  modifiers: [],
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
};
const forEachRow: BlockRow = {
  kind: "for",
  label: "range-based for loop",
  keyword: "for",
  describe: "for each ${var} in ${iterable}: ${body.describe}",
  slots: [
    one("type", ["#0"]),
    one("var", ["#1"]),
    { ...one("iterable", ["#2"]), before: " : " },
    { ...one("body", ["@after:)"]), blank: "{ }" },
  ],
};
const switchRow: BlockRow = {
  kind: "switch",
  label: "switch",
  keyword: "switch",
  describe: "switch on ${value}: ${body.describe}",
  slots: [one("value", ["#0"]), one("body", ["CompoundStatement"])],
};
/** a statement with one of its own before its test, for the row that has it (`if (int x = f(); x > 0)`: see `hasInit`) */
const withInit = (row: BlockRow): BlockRow => ({
  ...row,
  slots: [
    { ...list("init", ["#0"]), first: false },
    ...row.slots!.map((s) => ({
      ...s,
      take: (s.take as string[]).map((t) =>
        t.replace(/^#(\d)$/, (_, i) => `#${+i + 1}`)
      ),
    })),
  ],
});
/** has the `if`, `switch` or loop over a range `n` a statement before its test? */
const hasInit = (n: SyntaxNode, text: string): boolean => {
  let first = (n.getChild("ConditionClause") ?? n).getChild("(")?.nextSibling;
  while (first && /Comment$/.test(first.name)) first = first.nextSibling;
  return !!first && text[first.to - 1] === ";";
};

/** a function: with its body (`body`) or a declaration of it; `sign`: the `&` or `*` of what it returns */
const fn = (body: boolean, sign: "" | "&" | "*"): BlockRow => {
  const kind =
    (sign === "&" ? "reference-" : sign === "*" ? "pointer-" : "") +
    (body ? "function" : "prototype");
  const what = body ? "function" : "function declaration";
  const returning =
    sign === "&"
      ? "[?ret:, returning a reference to ${ret}]"
      : sign === "*"
        ? "[?ret:, returning a pointer to ${ret}]"
        : "[?ret:, returning ${ret}]";
  return {
    kind,
    label: what,
    describe: `${what} \${name} with \${params.length|parameter|parameters}${returning}`,
    modifiers: [
      "static",
      "virtual",
      "inline",
      "constexpr",
      "ExplicitFunctionSpecifier",
    ],
    // (what it returns is behind a sign; `f() &`; the last parameter of `f(int a, ...)`)
    shows: ["&", "&&", "*", "..."],
    slots: [
      // (a function with a body and no type is a constructor; the others have to have one)
      { ...list("ret", typeTakes), required: !body || !!sign },
      // (`(*f)`: the name of a pointer to a function)
      one("name", [...nameNodes, "ParenthesizedDeclarator"]),
      list("params", [
        "ParameterDeclaration",
        "OptionalParameterDeclaration",
        "VariadicParameterDeclaration",
      ]),
      list("qualifiers", [
        "Qualifier",
        "VirtualSpecifier",
        "Noexcept",
        "TrailingReturnType",
        "RequiresClause",
      ]),
      ...(body
        ? [
            {
              ...list("inits", ["FieldInitializer"]),
              before: " : ",
              first: false as const,
            },
            one("body", [
              "CompoundStatement",
              "DefaultMethodClause",
              "DeleteMethodClause",
              "TryStatement",
            ]),
          ]
        : // (`= 0`, a pure virtual function)
          [
            {
              ...list("value", ["Number"]),
              before: " = ",
              first: false as const,
            },
          ]),
    ],
  };
};

const classRow = (keyword: string, es: string): BlockRow => ({
  suffix: ";",
  kind: "class",
  label: es,
  keyword,
  describe: `${es} \${name}[?base:, \${base}] with \${body.describe}`,
  slots: [
    one("name", [
      "TypeIdentifier",
      "TemplateType",
      "ScopedTypeIdentifier",
      ...Object.keys(typeFamilies),
    ]),
    list("final", ["VirtualSpecifier"]),
    { ...list("base", ["BaseClassClause"]), first: afterSign(":") },
    one("body", ["FieldDeclarationList"]),
  ],
});

const enumRow = (keyword: string): BlockRow => ({
  suffix: ";",
  kind: "enum",
  label: "enum",
  keyword,
  describe: "enum[?name: ${name}] with ${values.describe}",
  slots: [
    // (its name is the first of them: `enum class E : T`)
    list("name", ["TypeIdentifier#0"]),
    {
      ...list("type", [
        "TypeIdentifier#1",
        "PrimitiveType",
        "SizedTypeSpecifier",
        ...Object.keys(typeFamilies),
      ]),
      before: " : ",
    },
    one("values", ["EnumeratorList"]),
  ],
});

const stream = (kind: string, label: string, word: string): BlockRow => ({
  kind,
  label,
  describe: `${word} \${stream}: \${items.length|value|values}`,
  slots: [one("stream", ["#0"]), { ...list("items", "*"), required: true }],
});

const member = (label: string, kind: string): BlockRow => ({
  kind,
  label,
  describe: `\${field} ${label === "field" ? "of" : "through"} \${object}`,
  slots: [one("object", ["#0"]), one("field", ["#1"])],
});

const unary = (kind: string, keyword: string, label: string): BlockRow => ({
  kind,
  label,
  keyword,
  describe: `${label} \${value}`,
  slots: [one("value", ["#0"])],
});

/** what is left of an initialized name when it is the only one a declaration has */
const SOLE = "SoleInitDeclarator";

/** the declarator of the function `n` declares, and the `&` or `*` in front of it */
function functionOf(
  n: SyntaxNode
): { node: SyntaxNode; sign: "" | "&" | "*" } | undefined {
  let sign: "" | "&" | "*" = "";
  let c = n.getChild("FunctionDeclarator");
  let at: SyntaxNode | null = n;
  while (!c && at) {
    const ref: SyntaxNode | null = at.getChild("ReferenceDeclarator");
    const ptr: SyntaxNode | null = at.getChild("PointerDeclarator");
    at = ref ?? ptr;
    if (!at) break;
    sign = ref ? "&" : "*";
    c = at.getChild("FunctionDeclarator");
  }
  return c ? { node: c, sign } : undefined;
}

/**
 * `Dog d(x);` in a body: the grammar reads a declaration of a function `d` that takes an `x`, which nobody writes there. It is a
 * variable made with `x`.
 */
function madeWith(n: SyntaxNode): boolean {
  if (!/^(CompoundStatement|CaseStatement)$/.test(n.parent?.name ?? ""))
    return false;
  const inParentheses = n
    .getChild("FunctionDeclarator")
    ?.getChild("ParameterList");
  const params = inParentheses?.getChildren("ParameterDeclaration") ?? [];
  return (
    params.length > 0 &&
    params.every(
      (p) =>
        p.firstChild?.name === "TypeIdentifier" &&
        p.firstChild.from === p.from &&
        p.firstChild.to === p.to
    )
  );
}

const signName = { "": "", "&": "Reference", "*": "Pointer" } as const;

/** the operator of a `<<` or `>>` node */
const shift = (n: SyntaxNode, text: string): string => {
  const op = n.getChild("BitOp");
  const s = op ? text.slice(op.from, op.to) : "";
  return s === "<<" || s === ">>" ? s : "";
};
/** `cout << a << b` is ONE block: is `n` a `<<` (or `>>`) of a chain that starts with a stream of the standard library? */
function streams(n: SyntaxNode, text: string): string {
  const op = shift(n, text);
  if (!op) return "";
  let first = n.firstChild;
  while (first?.name === "BinaryExpression" && shift(first, text) === op)
    first = first.firstChild;
  if (!first) return "";
  const name = text.slice(first.from, first.to).replace(/^std::/, "");
  return (op === "<<" ? /^(cout|cerr|clog)$/ : /^cin$/).test(name) ? op : "";
}

export const cppTable: BlockTable = {
  lang: "cpp",
  syntax: {
    pairs: { quotes: "\"'" },
    blockComment: ["/*", "*/"],
    strings: "\"'",
    multiline: "",
    stringPrefix: /[uULR8]/,
  },
  adjustChanges: cppChanges,
  css: statementsCss + cppCss,
  nodes: {
    Number: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    RawString: { ...leaf("literal", "string"), dataType: "string" },
    ConcatenatedString: { ...leaf("literal", "string"), dataType: "string" },
    CharLiteral: { ...leaf("literal", "character"), dataType: "character" },
    UserDefinedLiteral: { ...leaf("literal", "literal"), dataType: "other" },
    True: { ...leaf("literal", "boolean"), dataType: "boolean" },
    False: { ...leaf("literal", "boolean"), dataType: "boolean" },
    nullptr: leaf("literal", "null pointer"),
    NULL: leaf("literal", "null pointer"),
    this: { ...leaf("literal", "this"), dataType: "symbol" },
    Identifier: { ...leaf("literal", "name"), dataType: "symbol" },
    FieldIdentifier: { ...leaf("literal", "member name"), dataType: "symbol" },
    NamespaceIdentifier: {
      ...leaf("literal", "namespace name"),
      dataType: "symbol",
    },
    ScopedIdentifier: {
      ...leaf("literal", "qualified name"),
      dataType: "symbol",
    },
    ScopedFieldIdentifier: {
      ...leaf("literal", "qualified name"),
      dataType: "symbol",
    },
    TemplateFunction: {
      ...leaf("literal", "template name"),
      dataType: "symbol",
    },
    TemplateMethod: { ...leaf("literal", "template name"), dataType: "symbol" },
    DestructorName: leaf("literal", "destructor name"),
    OperatorName: leaf("literal", "operator name"),
    OperatorCast: leaf("literal", "conversion operator"),
    ...rows(typeNodes, leaf("type", "type")),
    // (`struct A;`, a declaration of its own: the parser gives the `;` to no node)
    TypeStatement: { ...leaf("type", "type"), suffix: ";" },
    ...Object.fromEntries(
      Object.entries(typeFamilies).map(([k, family]) => [
        k,
        { ...leaf("type", "type"), dataType: family },
      ])
    ),
    ...rows(declarators, leaf("declarator", "name")),
    ArithOp: leaf("operator", "operator"),
    CompareOp: leaf("operator", "operator"),
    LogicOp: leaf("operator", "operator"),
    BitOp: leaf("operator", "operator"),
    UpdateOp: { ...leaf("operator", "operator"), blank: "=" },
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },

    // (a directive's node includes the line break that ends it)
    PreprocDirective: {
      ...leaf("directive", "preprocessor directive"),
      trimEnd: true,
    },
    SystemLibString: leaf("literal", "header"),
    PreprocArg: leaf("literal", "replacement text"),
    Include: {
      trimEnd: true,
      kind: "include",
      label: "include",
      keyword: "#include",
      describe: "include ${header}",
      slots: [
        one("header", ["SystemLibString", "String"]),
        list("note", ["LineComment", "BlockComment"]),
      ],
    },
    Define: {
      trimEnd: true,
      kind: "define",
      label: "define",
      keyword: "#define",
      describe: "define ${name}[?value: as ${value}]",
      shows: ["..."],
      slots: [
        one("name", ["#0"]),
        {
          ...list("params", "*"),
          before: "(",
          first: false as const,
          noComments: true,
        },
        { ...list("value", ["PreprocArg"]), noComments: true },
        list("note", ["LineComment", "BlockComment"]),
      ],
    },
    UsingDeclaration: {
      kind: "using",
      label: "using",
      keyword: "using",
      describe: "using ${name}",
      slots: [one("name", "*")],
    },
    UsingNamespace: {
      kind: "using",
      label: "using namespace",
      keyword: "using namespace",
      describe: "using namespace ${name}",
      slots: [one("name", "*")],
    },
    AliasDeclaration: {
      kind: "type-alias",
      label: "type alias",
      keyword: "using",
      describe: "type ${name} stands for ${type}",
      slots: [one("name", ["#0"]), { ...one("type", ["#1"]), before: " = " }],
    },
    TypeDefinition: {
      kind: "type-alias",
      label: "typedef",
      keyword: "typedef",
      describe: "typedef ${type} as ${names}",
      slots: [one("type", ["#0"]), { ...list("names", "*"), required: true }],
    },
    NamespaceDefinition: {
      kind: "namespace",
      label: "namespace",
      keyword: "namespace",
      describe: "namespace[?name: ${name}]: ${body.describe}",
      shows: ["::"],
      slots: [
        { ...list("name", ["Identifier", "NamespaceIdentifier"]), sep: "::" },
        one("body", ["CompoundStatement", "DeclarationList"]),
      ],
    },
    // (`namespace a = b::c;`)
    NamespaceAlias: {
      kind: "type-alias",
      label: "namespace alias",
      keyword: "namespace",
      describe: "namespace ${name} stands for ${target}",
      slots: [one("name", ["#0"]), { ...one("target", ["#1"]), before: " = " }],
    },

    Declaration: {
      kind: "variable",
      label: "variable",
      modifiers: ["const", "static", "constexpr", "extern"],
      describe: "variable ${name}, a ${type}[?value:, set to ${value}]",
      slots: [
        one("type", ["#0"]),
        one("name", ["#1"]),
        // (`int x(1);` has no sign)
        { ...list("value", "*"), before: " = ", or: ["="] },
      ],
    },
    Declarations: {
      kind: "variables",
      label: "variables",
      modifiers: ["const", "static", "constexpr", "extern"],
      describe: "${items.length|variable|variables} of type ${type}",
      // (a member's value: `int a, b = 1;` in a class)
      shows: ["=", ":"],
      slots: [one("type", ["#0"]), list("items", "*")],
    },
    InitDeclarator: {
      kind: "declarator",
      label: "initialized name",
      describe: "${name} set to ${value}",
      slots: [
        one("name", ["#0"]),
        { ...one("value", ["#1"]), before: " = ", or: ["="] },
      ],
    },
    // (a member of a class: `int x = 0;`)
    FieldDeclaration: {
      kind: "field",
      label: "member variable",
      modifiers: ["const", "static", "constexpr", "mutable"],
      describe:
        "member variable ${name}, a ${type}[?value:, set to ${value.describe}]",
      slots: [
        one("type", ["#0"]),
        one("name", ["#1"]),
        { ...list("value", "*"), before: " = ", or: ["="] },
      ],
    },
    // (`int x : 3;`)
    BitField: {
      kind: "field",
      label: "member variable",
      modifiers: ["const", "static", "constexpr", "mutable"],
      // (`int : 3;` has no name)
      describe:
        "member variable[?name: ${name.and},] a ${type} of ${size} bits",
      slots: [
        one("type", ["#0"]),
        { ...list("name", ["FieldIdentifier"]), sep: ", " },
        { ...one("size", ["BitfieldClause"]), before: " : " },
      ],
    },
    CtorArgs: {
      kind: "constructor-arguments",
      label: "constructor arguments",
      describe: "${args.length|argument|arguments}",
      slots: [list("args", "*")],
    },
    InitializerList: {
      kind: "braces",
      label: "braced list",
      describe: "list of ${items.length|item|items}",
      slots: [list("items", "*")],
    },

    FunctionDefinition: fn(true, ""),
    UnreadFunction: leaf("unread", "unreadable function"),
    ReferenceFunction: fn(true, "&"),
    PointerFunction: fn(true, "*"),
    Prototype: fn(false, ""),
    ReferencePrototype: fn(false, "&"),
    PointerPrototype: fn(false, "*"),
    Qualifier: leaf("keyword", "const"),
    VirtualSpecifier: leaf("keyword", "specifier"),
    Noexcept: leaf("keyword", "noexcept"),
    DefaultMethodClause: leaf("keyword", "default"),
    DeleteMethodClause: leaf("keyword", "deleted"),
    ParameterDeclaration: {
      kind: "parameter",
      label: "parameter",
      modifiers: ["const"],
      describe: "parameter[?name: ${name}], a ${type}",
      slots: [one("type", ["#0"]), list("name", "*")],
    },
    OptionalParameterDeclaration: {
      kind: "parameter",
      label: "parameter with a default",
      modifiers: ["const"],
      describe: "parameter ${name}, a ${type}, by default ${value}",
      slots: [
        one("type", ["#0"]),
        one("name", ["#1"]),
        { ...one("value", ["#2"]), before: " = " },
      ],
    },
    VariadicParameterDeclaration: leaf("parameter", "variadic parameter"),
    FieldInitializer: {
      kind: "member-initializer",
      label: "member initializer",
      describe: "initialize ${name} with ${value.describe}",
      slots: [one("name", ["#0"]), { ...one("value", ["#1"]), blank: "()" }],
    },
    LambdaExpression: {
      kind: "lambda",
      label: "lambda",
      describe:
        "lambda with ${params.length|parameter|parameters}: ${body.describe}",
      slots: [
        one("capture", ["LambdaCaptureSpecifier"]),
        // (`[] { }` has no parentheses)
        { ...list("params", ["ParameterList"]), first: between("(", ")") },
        {
          ...list("ret", ["TrailingReturnType"]),
          before: " ",
          first: afterSign("->"),
        },
        one("body", ["CompoundStatement"]),
      ],
    },
    LambdaCaptureSpecifier: { ...leaf("capture", "captures"), blank: "[]" },
    TrailingReturnType: leaf("type", "return type"),
    RequiresClause: leaf("type", "constraint"),
    // (what is left of a declarator with no name: the `&` of `f(const A &)`, the `[]` of `f(int[])`)
    AbstractDeclarator: leaf("declarator", "declarator"),
    ParamPack: leaf("literal", "parameter pack"),
    Attribute: leaf("keyword", "attribute"),

    ClassSpecifier: classRow("class", "class"),
    StructSpecifier: classRow("struct", "struct"),
    BaseClassClause: leaf("type", "base classes"),
    AccessSpecifier: leaf("access", "access label"),
    FieldDeclarationList: {
      kind: "block",
      label: "members",
      describe: "${body.length|member|members}",
      blank: "{ }",
      slots: [list("body", "*")],
    },
    FriendDeclaration: {
      kind: "friend",
      label: "friend",
      keyword: "friend",
      describe: "friend ${item.describe}",
      slots: [one("item", "*")],
    },
    EnumSpecifier: enumRow("enum"),
    EnumClass: enumRow("enum class"),
    UnionSpecifier: { ...leaf("union", "union"), suffix: ";" },
    EnumeratorList: {
      kind: "enum-values",
      label: "enum values",
      describe: "${items.length|value|values}",
      slots: [list("items", "*")],
    },
    Enumerator: {
      kind: "enum-value",
      label: "enum value",
      describe: "${name}[?value: set to ${value}]",
      slots: [one("name", ["#0"]), { ...list("value", "*"), before: " = " }],
    },
    TemplateDeclaration: {
      suffix: ";",
      kind: "template",
      label: "template",
      keyword: "template",
      describe: "template ${params}: ${item.describe}",
      slots: [one("params", ["TemplateParameterList"]), one("item", "*")],
    },
    // (`template <class T> requires C<T> …`)
    ConstrainedTemplate: {
      suffix: ";",
      kind: "template",
      label: "template",
      keyword: "template",
      describe: "template ${params} ${constraint}: ${item.describe}",
      slots: [
        one("params", ["TemplateParameterList"]),
        list("constraint", ["RequiresClause"]),
        one("item", "*"),
      ],
    },
    TemplateParameterList: leaf("type", "template parameters"),

    CompoundStatement: {
      kind: "block",
      label: "block",
      describe: "${body.length|statement|statements}",
      blank: "{ }",
      slots: [list("body", "*")],
    },
    ExpressionStatement: {
      kind: "statement",
      label: "statement",
      describe: "${expr.describe}",
      slots: [one("expr", ["#0"])],
    },
    EmptyStatement: leaf("empty", "empty statement"),
    IfStatement: ifRow,
    IfInit: withInit(ifRow),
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
    // (any of the three parts may be left out, and Lezer gives the `;` between them no node)
    ForStatement: {
      kind: "for",
      label: "for loop",
      keyword: "for",
      describe: "for loop[?parts: over ${parts.header}]: ${body.describe}",
      slots: [
        { ...list("parts", "*"), places: ";" },
        { ...one("body", ["@after:)"]), blank: "{ }" },
      ],
    },
    ForRangeLoop: forEachRow,
    ForRangeInit: withInit(forEachRow),
    SwitchStatement: switchRow,
    SwitchInit: withInit(switchRow),
    CaseStatement: {
      kind: "case",
      label: "case",
      keyword: "case",
      describe: "case ${value}: ${body.length|statement|statements}",
      slots: [one("value", ["#0"]), list("body", "*")],
    },
    DefaultCase: {
      kind: "case",
      label: "default case",
      keyword: "default",
      describe: "default case: ${body.length|statement|statements}",
      slots: [list("body", "*")],
    },
    ReturnStatement: {
      kind: "return",
      label: "return",
      keyword: "return",
      describe: "return[?value: ${value}]",
      slots: [list("value", "*")],
    },
    BreakStatement: leaf("jump", "break"),
    ContinueStatement: leaf("jump", "continue"),
    ThrowStatement: {
      kind: "throw",
      label: "throw",
      keyword: "throw",
      describe: "throw[?value: ${value}]",
      slots: [list("value", "*")],
    },
    TryStatement: {
      kind: "try",
      label: "try",
      keyword: "try",
      describe: "try, with ${catches.length|catch|catches}",
      slots: [
        one("body", ["CompoundStatement"]),
        {
          ...list("catches", ["CatchClause"]),
          required: true,
          blank: "catch (...) { }",
        },
      ],
    },
    CatchClause: {
      kind: "catch",
      label: "catch",
      keyword: "catch",
      describe: "catch[?params: ${params}][?words: anything]: ${body.describe}",
      shows: ["..."],
      slots: [
        list("params", ["ParameterDeclaration"]),
        one("body", ["CompoundStatement"]),
      ],
    },

    StreamOutput: stream("output", "output", "write to"),
    StreamInput: stream("input", "input", "read from"),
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
    Dereference: unary("dereference", "*", "value at"),
    AddressOf: unary("address-of", "&", "address of"),
    UpdateExpression: {
      kind: "update",
      label: "increment or decrement",
      describe: "${value} ${op}",
      slots: [one("value", ["#0"]), { ...one("op", ["#1"]), blank: "" }],
    },
    PrefixUpdate: {
      kind: "update",
      label: "increment or decrement",
      describe: "${op} ${value}",
      slots: [{ ...one("op", ["#0"]), blank: "" }, one("value", ["#1"])],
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
    CompoundAssignment: {
      kind: "assign",
      label: "update",
      describe: "${target} ${op} ${value}",
      slots: [one("target", ["#0"]), one("op", ["#1"]), one("value", ["#2"])],
    },
    // (the grammar reads `*p = 5` as `*(p = 5)`: it is shown as what C++ means by it)
    PointerAssignment: {
      kind: "assign",
      label: "assignment through a pointer",
      keyword: "*",
      describe: "set the value at ${target} to ${value}",
      slots: [
        one("target", ["#0"]),
        { ...one("value", ["#1"]), before: " = " },
      ],
    },
    PointerCompoundAssignment: {
      kind: "assign",
      label: "update through a pointer",
      keyword: "*",
      describe: "the value at ${target} ${op} ${value}",
      slots: [one("target", ["#0"]), one("op", ["#1"]), one("value", ["#2"])],
    },
    ConditionalExpression: {
      kind: "conditional",
      label: "conditional",
      describe: "${then} if ${test}, else ${else}",
      slots: [
        one("test", ["#0"]),
        { ...one("then", ["#1"]), before: " ? " },
        { ...one("else", ["#2"]), before: " : " },
      ],
    },
    CommaExpression: {
      kind: "comma",
      label: "sequence",
      describe: "${items.length|expression|expressions} in turn",
      slots: [list("items", "*")],
    },
    ParenthesizedExpression: {
      kind: "paren",
      label: "parentheses",
      describe: "${parts.spaced} in parentheses",
      slots: [{ ...list("parts", "*"), required: true }],
    },
    CallExpression: {
      kind: "call",
      label: "call",
      describe: "call to ${func} with ${args.length|argument|arguments}",
      slots: [one("func", ["#0"]), list("args", "*")],
    },
    FieldExpression: member("field", "member"),
    ArrowExpression: member("arrow", "arrow"),
    SubscriptExpression: {
      kind: "index",
      label: "index",
      describe: "${object} at ${index}",
      slots: [one("object", ["#0"]), { ...list("index", "*"), required: true }],
    },
    CastExpression: {
      kind: "cast",
      label: "cast",
      describe: "${value} as ${type}",
      slots: [one("type", ["#0"]), one("value", ["#1"])],
    },
    SizeofExpression: {
      ...unary("sizeof", "sizeof", "size of"),
      shows: ["..."],
    },
    CompoundLiteralExpression: {
      kind: "construct",
      label: "braced value",
      describe: "${type} of ${value.describe}",
      slots: [one("type", ["#0"]), one("value", ["#1"])],
    },
    NewExpression: {
      kind: "new",
      label: "new",
      keyword: "new",
      describe: "new ${type}",
      slots: [
        one("type", ["#0"]),
        list("size", ["NewDeclarator"]),
        list("args", ["ArgumentList", "InitializerList"]),
      ],
    },
    // (`new (p) A()`: where it is made)
    NewAt: {
      kind: "new",
      label: "new",
      keyword: "new",
      describe: "new ${type} at ${place}",
      slots: [
        list("place", ["Placement"]),
        one("type", typeTakes),
        list("size", ["NewDeclarator"]),
        list("args", ["ArgumentList", "InitializerList"]),
      ],
    },
    Placement: leaf("type", "place"),
    NewDeclarator: leaf("type", "array size"),
    DeleteExpression: { ...unary("delete", "delete", "delete"), shows: ["::"] },
    DeleteArray: {
      ...unary("delete", "delete[]", "delete the array"),
      shows: ["::"],
    },
  },
  // (read as their text)
  opaque: [
    "LinkageSpecification",
    "StaticAssertDeclaration",
    "GotoStatement",
    "LabeledStatement",
    "ConceptDefinition",
    "TemplateInstantiation",
    "AttributeStatement",
    "ExportDeclaration",
    "ImportDeclaration",
    "ModuleDeclaration",
    "CoReturnStatement",
    "CoYieldStatement",
    "CoAwaitExpression",
    "RequiresExpression",
    "ParameterPackExpansion",
    "InitializerPair",
    "AttributeSpecifier",
  ],
  // (the grammar wants a line break after a directive, and the last line of a text has none)
  harmless: (n) => {
    let top = n.node;
    while (top.parent) top = top.parent;
    return (
      n.from === n.to &&
      n.to === top.to &&
      n.node.parent?.name === "PreprocDirective"
    );
  },
  lineComment: "//",
  lineContinues: true,
  separators: {
    parts: "; ",
    args: ", ",
    params: ", ",
    items: ", ",
    inits: ", ",
    roots: "\n",
  },
  // eslint-disable-next-line complexity -- flat: one case per node type
  kindOf: (n: SyntaxNode, text: string) => {
    switch (n.name) {
      case "PreprocDirective":
        if (n.getChild("#include"))
          return n.getChild("SystemLibString") || n.getChild("String")
            ? "Include"
            : undefined;
        return n.getChild("#define") && n.getChild("Identifier")
          ? "Define"
          : undefined;
      case "IfStatement":
        return hasInit(n, text) ? "IfInit" : undefined;
      case "SwitchStatement":
        return hasInit(n, text) ? "SwitchInit" : undefined;
      case "ForRangeLoop":
        return hasInit(n, text) ? "ForRangeInit" : undefined;
      case "FunctionDefinition": {
        const f = functionOf(n);
        // (what error recovery calls a function and gives no `(…)`: its text. Its key must not be a function's, as the same text
        // can be read as one after other code, and an old block is kept by its range and key)
        if (!f && !n.getChild("OperatorCast")) return "UnreadFunction";
        return f?.sign ? `${signName[f.sign]}Function` : undefined;
      }
      case "Declaration":
      case "FieldDeclaration": {
        // (a type defined inside a class is itself the member: no name is declared with it)
        if (
          /Specifier$/.test(n.lastChild?.name ?? "") &&
          n.lastChild!.lastChild
        )
          if (/List$/.test(n.lastChild!.lastChild.name)) return "OwnType";
        const f = functionOf(n);
        if (f && !madeWith(n)) return `${signName[f.sign]}Prototype`;
        if (n.getChild("BitfieldClause")) return "BitField";
        return n.getChild(",") ? "Declarations" : undefined;
      }
      // (looked through: the function's parts are the function block's)
      case "FunctionDeclarator":
        // (`int (*f)(int) = g;`: a variable)
        if (n.parent?.name === "InitDeclarator") return "AbstractDeclarator";
        return n.parent && functionOf(n.parent) ? "OwnDeclarator" : undefined;
      case "PointerDeclarator":
      case "ReferenceDeclarator":
        return n.getChild("FunctionDeclarator") ||
          n.getChild("PointerDeclarator")?.getChild("FunctionDeclarator")
          ? "OwnDeclarator"
          : undefined;
      case "const":
        return n.parent?.name === "FunctionDeclarator"
          ? "Qualifier"
          : undefined;
      case "InitDeclarator":
        return n.parent?.getChild(",") ? undefined : SOLE;
      case "NamespaceDefinition":
        return n.lastChild?.name === "ScopedIdentifier" ||
          (!n.getChild("CompoundStatement") && !n.getChild("DeclarationList"))
          ? "NamespaceAlias"
          : undefined;
      case "TemplateDeclaration":
        return n.getChild("RequiresClause") ? "ConstrainedTemplate" : undefined;
      case "NewExpression":
        return /^\s*\(/.test(text.slice(n.from + 3, n.to)) &&
          n.getChild("ArgumentList")
          ? "NewAt"
          : undefined;
      case "AbstractPointerDeclarator":
      case "AbstractReferenceDeclarator":
      case "AbstractArrayDeclarator":
        return /ParameterDeclaration$/.test(n.parent?.name ?? "")
          ? "AbstractDeclarator"
          : undefined;
      case "ArgumentList":
        if (n.parent?.name === "NewExpression" && n.prevSibling?.name === "new")
          return "Placement";
        return /^(InitDeclarator|FieldInitializer)$/.test(n.parent?.name ?? "")
          ? "CtorArgs"
          : undefined;
      case "ParameterList": {
        const d = n.parent?.parent;
        return d?.name === "Declaration" && madeWith(d)
          ? "CtorArgs"
          : undefined;
      }
      case "ParameterDeclaration": {
        const d = n.parent?.parent?.parent;
        return d?.name === "Declaration" && madeWith(d) ? "OwnArg" : undefined;
      }
      case "PrimitiveType":
      case "SizedTypeSpecifier":
      case "ScopedTypeIdentifier":
        return isStatement(n)
          ? "TypeStatement"
          : typeFamily(text.slice(n.from, n.to));
      case "TemplateType":
        return isStatement(n) ? "TypeStatement" : undefined;
      case "TypeIdentifier": {
        const d = n.parent?.parent?.parent?.parent;
        return d?.name === "Declaration" && madeWith(d)
          ? "Identifier"
          : typeFamily(text.slice(n.from, n.to));
      }
      case "ClassSpecifier":
      case "StructSpecifier":
        return n.getChild("FieldDeclarationList")
          ? undefined
          : isStatement(n)
            ? "TypeStatement"
            : "TypeRef";
      case "EnumSpecifier":
        return !n.getChild("EnumeratorList")
          ? isStatement(n)
            ? "TypeStatement"
            : "TypeRef"
          : n.getChild("class") || n.getChild("struct")
            ? "EnumClass"
            : undefined;
      // (the parentheses of `do … while (x)` are the statement's own)
      case "ParenthesizedExpression":
        return n.parent?.name === "DoStatement" ? "OwnParens" : undefined;
      case "PointerExpression": {
        if (text[n.from] === "&") return "AddressOf";
        const assigned = n.getChild("AssignmentExpression");
        return !assigned
          ? "Dereference"
          : assigned.getChild("UpdateOp")
            ? "PointerCompoundAssignment"
            : "PointerAssignment";
      }
      case "UpdateExpression":
        return n.firstChild?.name === "UpdateOp" ? "PrefixUpdate" : undefined;
      case "AssignmentExpression":
        return n.parent?.name === "PointerExpression" &&
          text[n.parent.from] === "*"
          ? "OwnAssignment"
          : n.getChild("UpdateOp")
            ? "CompoundAssignment"
            : undefined;
      case "BinaryExpression": {
        const op = streams(n, text);
        if (!op) return undefined;
        const up = n.parent;
        return up?.name === "BinaryExpression" &&
          up.firstChild?.from === n.from &&
          streams(up, text) === op
          ? "StreamPart"
          : op === "<<"
            ? "StreamOutput"
            : "StreamInput";
      }
      // (the `<<` between the values of a stream is not a block)
      case "BitOp":
        return n.parent?.name === "BinaryExpression" && streams(n.parent, text)
          ? "StreamOp"
          : undefined;
      case "FieldExpression": {
        const object = n.firstChild;
        const field = n.lastChild;
        return object &&
          field &&
          text.slice(object.to, field.from).includes("->")
          ? "ArrowExpression"
          : undefined;
      }
      case "UsingDeclaration":
        return n.getChild("namespace") ? "UsingNamespace" : undefined;
      case "ExpressionStatement":
        return n.firstChild ? undefined : "EmptyStatement";
      case "CaseStatement":
        return n.getChild("default") ? "DefaultCase" : undefined;
      case "DeleteExpression":
        return n.getChild("[") ? "DeleteArray" : undefined;
      default:
        return undefined;
    }
  },
  emptyChange: (slot, text, snippet) => {
    const owner = slot.owner;
    const put = (at: number, s: string) => ({ from: at, to: at, insert: s });
    // (comments and strings made blank, so that their signs do not count)
    const code = () =>
      text.replace(
        /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g,
        (m) => m.replace(/[^\n]/g, "_")
      );
    const after = (sign: string, from: number): number => {
      const at = code().indexOf(sign, from);
      return at >= 0 && at < owner.to ? at : -1;
    };
    const name = owner.slots.find((s) => s.name === "name")?.nodes[0];
    if (/function|prototype/.test(owner.kind) && name) {
      const open = after("(", name.to);
      if (open < 0) return undefined;
      if (slot.name === "params") return put(open + 1, snippet);
      const body = owner.slots.find((s) => s.name === "body")?.nodes[0];
      const end = code().lastIndexOf(")", body ? body.from : owner.to);
      if (slot.name === "inits") {
        const nodesOf = (which: string) =>
          owner.slots.find((s) => s.name === which)?.nodes ?? [];
        // (only a constructor has them, and it returns nothing; they come after its `noexcept`)
        if (nodesOf("ret").length) return undefined;
        const signs = nodesOf("qualifiers").map((n) => n.to);
        return put(Math.max(end + 1, ...signs), " : " + snippet);
      }
    }
    if (owner.kind === "case" && slot.name === "body") {
      const value = owner.slots.find((s) => s.name === "value")?.nodes[0];
      const colon = code()
        .slice(0, owner.to)
        .replace(/::/g, "__")
        .indexOf(":", value ? value.to : owner.from);
      return colon >= 0 ? put(colon + 1, " " + snippet) : undefined;
    }
    if (
      (owner.kind === "return" || owner.kind === "throw") &&
      text[owner.to - 1] === ";"
    )
      return put(owner.to - 1, " " + snippet);
    return undefined;
  },
  separatorFor: (slot, text) => {
    const line = lineSeparator(" ")(slot, text);
    if (line !== undefined) return line;
    if (slot.owner.kind === "output") return " << ";
    if (slot.owner.kind === "input") return " >> ";
    // (the values of an enum each start a line when the first does)
    if (slot.owner.kind === "enum-values" && slot.nodes.length) {
      const at = slot.nodes[0].from;
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      if (!before.trim()) return ",\n" + before;
    }
    return undefined;
  },
  statementSlots: ["body", "roots", "note"],
  statementSuffix: ";",
  templates: {
    variable: {
      text: "${type|int} ${name|x} = ${value};",
      kind: "variable",
      stmt: true,
    },
    function: {
      text: "${type|void} ${name|run}(${ptype|int} ${param|x}) {\n}",
      kind: "function",
      stmt: true,
    },
    call: { text: "${func}(${arg})", kind: "call" },
    print: {
      text: "std::cout << ${value} << std::endl;",
      kind: "statement",
      stmt: true,
    },
    "if-else": {
      text: "if (${test}) {\n} else {\n}",
      kind: "if",
      stmt: true,
    },
    while: {
      text: "while (${test}) {\n}",
      kind: "while",
      stmt: true,
    },
    for: {
      text: "for (int ${i|i} = 0; ${i2|i} < ${n}; ${i3|i}++) {\n}",
      kind: "for",
      stmt: true,
    },
    "for-each": {
      text: "for (auto ${item|x} : ${items}) {\n}",
      kind: "for",
      stmt: true,
    },
    switch: {
      text: "switch (${value}) {\ncase ${match|1}:\n    break;\n}",
      kind: "switch",
      stmt: true,
    },
    class: {
      text: "class ${name|Point} {\npublic:\n    ${type|int} ${field|x};\n};",
      kind: "class",
      stmt: true,
    },
    struct: {
      text: "struct ${name|Point} {\n    ${type|int} ${field|x};\n};",
      kind: "class",
      stmt: true,
    },
    return: { text: "return ${value};", kind: "return", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    list: { text: "{${a}, ${b}}", kind: "braces" },
  },
};
export { parser as cppParser };
export const cpp = lezerLanguage(parser as never, cppTable);

export { cppEs } from "./spanish";
export { cppChanges } from "./changes";
