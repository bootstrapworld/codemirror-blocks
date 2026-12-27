/**
 * Pyret for @bootstrapworld/cm6-blocks. Pyret's grammar is whitespace-sensitive (`f(x)` is a call, `f (x)` is two expressions;
 * `a-b` is one name, `a - b` a subtraction) so the reader is a small parser of our own (`read.ts`), written from the grammar the
 * language publishes, and not a Lezer grammar. The colors and the indentation of the text are the plain CodeMirror 6 language
 * `@bootstrapworld/codemirror-lang-pyret`, which the table includes the way the Python mode includes `@lezer/python`.
 */
import {
  leaf,
  list,
  one,
  lezerLanguage,
  lineSeparator,
  statementsCss,
  type BlockRow,
  type BlockTable,
  afterSign,
} from "@bootstrapworld/cm6-blocks";
import { pyret as pyretSupport } from "@bootstrapworld/codemirror-lang-pyret";
import { emptyChange } from "./empty";
import { explainPyret, pyretErrors, pyretParser } from "./tree";

export { pyretErrors, pyretParser, explainPyret };
export { pyretEs, translateError } from "./spanish";

/** one block: whichever no other slot took */
const rest = (name: string) => ({
  name,
  kind: "one" as const,
  take: "*" as const,
});

/**
 * a list that has to hold something: deleting all of it leaves `blank` (a name: the `...` of the language stands only for a value or a
 * statement)
 */
const filled = (name: string, take: string[] | "*", blank = "___") => ({
  ...list(name, take),
  required: true,
  blank,
});

/** a part that has to be there and is a name: deleting it leaves `___` */
const named = (name: string, take: string[]) => ({
  ...one(name, take),
  blank: "___",
});

/** the annotation nodes, for the slots that hold one */
const ANN = [
  "AnnName",
  "AnnDot",
  "AnnApp",
  "AnnArrow",
  "AnnRecord",
  "AnnTuple",
  "AnnPred",
  // (the type-family rows that stand in for `AnnName` and `AnnDot`)
  "AnnNumber",
  "AnnString",
  "AnnBoolean",
];
/** the family row of the name of an annotation (`N.Number` by its last part); undefined: it is in none */
function annFamily(name: string): string | undefined {
  const last = name.slice(name.lastIndexOf(".") + 1).trim();
  if (
    /^(?:Number|Exactnum|Roughnum|Num(?:Integer|Rational|Positive|Negative|NonNegative|NonPositive))$/.test(
      last
    )
  )
    return "AnnNumber";
  if (last === "String") return "AnnString";
  if (last === "Boolean") return "AnnBoolean";
  return undefined;
}
const ann = (name = "ann", before?: string) => ({
  ...list(name, ANN),
  ...(before ? { before } : {}),
});

/** a statement list: a `Block` (the body of a function, an `if` branch...) */
const body = (kind: string, label: string): BlockRow => ({
  kind,
  label,
  describe: "${body.length|statement|statements}",
  // an empty body is zero width after the colon: its first statement goes right there
  openList: true,
  slots: [list("body", "*")],
});

/** a form with a keyword and a list of blocks */
const keyed = (
  kind: string,
  label: string,
  keyword: string,
  describe: string | undefined,
  slots: NonNullable<BlockRow["slots"]>
): BlockRow => ({
  kind,
  label,
  keyword,
  ...(describe ? { describe } : {}),
  slots,
});

const BLOCK = ["Block"];

/** the parts of a function (`fun`, `lam`, `method`) */
const funSlots = (hasName: boolean) => [
  ...(hasName ? [named("name", ["Name", "Prop"])] : []),
  list("typeParams", ["TyParams"]),
  list("params", ["ParamList"]),
  { ...list("returns", ["ReturnAnn"]), first: afterSign("->") },
  list("doc", ["Doc"]),
  one("body", BLOCK),
  list("where", ["Where"]),
];

/**
 * what a type that goes from `(A, B -> C)` leaves: the last one a blank (`( -> C)` is a type, `(A -> )` is none), and the one before the arrow takes
 * the comma before it
 */
const arrowWithout: NonNullable<
  NonNullable<BlockRow["slots"]>[number]["needed"]
> = ({ text, node, prev, next }) => {
  if (!next) return "___";
  const last = text.slice(node.to, next.from).trim().startsWith("->");
  return last && prev && text.slice(prev.to, node.from).trim() === ","
    ? { from: prev.to, to: node.to, insert: "" }
    : undefined;
};

export const pyretTable: BlockTable = {
  lang: "pyret",
  // (the shape of a block says where it ends, and where a branch starts)
  quiet: ["end", "then"],
  syntax: { blockComment: ["#|", "|#"] },
  css: statementsCss,
  // text mode: the highlighting and indentation of the site's own mode, a plain CodeMirror 6 language with no blocks in it
  extensions: [pyretSupport()],
  nodes: {
    Name: leaf("literal", "name", "symbol"),
    Prop: leaf("literal", "property"),
    Module: leaf("literal", "module"),
    SpecName: leaf("literal", "provided name"),
    SpecKind: leaf("keyword", "kind of name"),
    Star: leaf("literal", "everything"),
    ColumnName: leaf("literal", "column name"),
    Direction: leaf("keyword", "direction"),
    Number: leaf("literal", "number", "number"),
    String: leaf("literal", "string", "string"),
    Boolean: leaf("literal", "boolean", "boolean"),
    Blank: leaf("blank", "blank"),
    Op: leaf("operator", "operator"),
    CheckOp: leaf("operator", "test operator"),
    Shadow: leaf("keyword", "shadow"),
    Ref: leaf("keyword", "ref"),
    AnnName: leaf("annotation", "annotation"),
    AnnDot: leaf("annotation", "annotation"),
    // (a number, a string or a boolean is coloured as its values are: `kindOf`)
    AnnNumber: leaf("annotation", "annotation", "number"),
    AnnString: leaf("annotation", "annotation", "string"),
    AnnBoolean: leaf("annotation", "annotation", "boolean"),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },

    Paren: {
      kind: "paren",
      label: "parentheses",
      describe: "(${expr})",
      brackets: true,
      slots: [one("expr", ["#0"])],
    },
    Binary: {
      kind: "binary",
      label: "operation",
      describe: "${left} ${rest.spaced}",
      slots: [one("left", ["#0"]), { ...list("rest", "*"), operands: true }],
    },
    App: {
      kind: "call",
      label: "call",
      describe: "call to ${func} with ${args.length|argument|arguments}",
      slots: [one("func", ["#0"]), list("args", ["ArgList"])],
    },
    Dot: {
      kind: "member",
      label: "field access",
      describe: "${obj} dot ${prop}",
      slots: [one("obj", ["#0"]), { ...named("prop", ["Prop"]), before: "." }],
    },
    GetBang: {
      kind: "member",
      label: "reference access",
      describe: "${obj} bang ${prop}",
      slots: [one("obj", ["#0"]), { ...named("prop", ["Prop"]), before: "!" }],
    },
    Bracket: {
      kind: "index",
      label: "index",
      describe: "${obj} at ${index}",
      slots: [one("obj", ["#0"]), one("index", ["#1"])],
    },
    Extend: {
      kind: "extend",
      label: "extension",
      describe: "${obj} extended with ${fields.length|field|fields}",
      shows: ["."],
      slots: [one("obj", ["#0"]), list("fields", "*")],
    },
    Update: {
      kind: "extend",
      label: "update",
      describe: "${obj} updated with ${fields.length|field|fields}",
      shows: ["!"],
      slots: [one("obj", ["#0"]), list("fields", "*")],
    },
    TupleGet: {
      kind: "member",
      label: "tuple access",
      describe: "${obj} part ${index}",
      shows: ["."],
      slots: [one("obj", ["#0"]), one("index", ["Number"])],
    },
    Tuple: {
      kind: "tuple",
      label: "tuple",
      describe: "tuple of ${items.length|item|items}",
      slots: [filled("items", "*", "...")],
    },
    Object: {
      kind: "object",
      label: "object",
      describe: "object with ${fields.length|field|fields}",
      slots: [list("fields", "*")],
    },
    Field: {
      kind: "field",
      label: "field",
      describe: "${key}: ${value}",
      slots: [
        named("key", ["Prop"]),
        { ...one("value", ["#1"]), before: ": " },
      ],
    },
    RefField: {
      kind: "field",
      label: "ref field",
      keyword: "ref",
      describe: "${key}: ${value}",
      slots: [
        named("key", ["Prop"]),
        ann("ann", " :: "),
        { ...one("value", ["#1"]), before: ": " },
      ],
    },
    MethodField: keyed(
      "method",
      "method",
      "method",
      "method ${name} with ${params.length|parameter|parameters}",
      funSlots(true)
    ),
    Construct: {
      kind: "array",
      label: "construction",
      describe: "${constructor} of ${items.length|item|items}",
      slots: [one("constructor", ["#0"]), list("items", "*")],
    },
    Inst: {
      kind: "instantiate",
      label: "type arguments",
      describe: "${func} with type arguments ${types}",
      shows: ["<", ">"],
      slots: [one("func", ["#0"]), filled("types", "*")],
    },
    Lambda: keyed(
      "function",
      "lambda",
      "lam",
      "lambda with ${params.length|parameter|parameters}",
      funSlots(false)
    ),
    Method: keyed(
      "method",
      "method",
      "method",
      "method with ${params.length|parameter|parameters}",
      funSlots(false)
    ),
    Fun: keyed(
      "function",
      "function",
      "fun",
      "function ${name} with ${params.length|parameter|parameters}",
      funSlots(true)
    ),
    UserBlock: keyed("block", "block", "block", "block", [one("body", BLOCK)]),
    Block: body("body", "body"),
    Where: keyed("where", "where", "where", "where block", [
      one("body", BLOCK),
    ]),
    Doc: keyed("doc", "documentation", "doc", "documentation: ${text.bare}", [
      { ...one("text", ["String"]), blank: '""' },
    ]),
    ReturnAnn: keyed("annotation", "return type", "->", "returns ${ann}", [
      named("ann", ANN),
    ]),

    Binding: {
      kind: "binding",
      label: "binding",
      describe: "${name}[?ann:, a ${ann}]",
      slots: [
        list("marks", ["Shadow", "Ref"]),
        named("name", ["Name"]),
        ann("ann", " :: "),
      ],
    },
    TupleBinding: {
      kind: "binding",
      label: "tuple binding",
      describe: "tuple binding of ${parts}",
      slots: [filled("parts", "*")],
    },
    Let: {
      kind: "assign",
      label: "definition",
      describe: "define ${binding} as ${value}",
      slots: [
        named("binding", ["Binding", "TupleBinding"]),
        { ...one("value", ["#1"]), before: " = " },
      ],
    },
    Var: keyed("declare", "variable", "var", "variable ${binding}", [
      named("binding", ["Binding"]),
      { ...one("value", ["#1"]), before: " = " },
    ]),
    Rec: keyed(
      "declare",
      "recursive definition",
      "rec",
      "define ${binding} recursively as ${value}",
      [
        named("binding", ["Binding"]),
        { ...one("value", ["#1"]), before: " = " },
      ]
    ),
    Assign: {
      kind: "assign",
      label: "assignment",
      describe: "set ${target} to ${value}",
      slots: [
        named("target", ["#0"]),
        { ...one("value", ["#1"]), before: " := " },
      ],
    },
    Contract: {
      kind: "contract",
      label: "contract",
      describe: "${name} has the type ${ann}",
      slots: [
        named("name", ["Name"]),
        list("typeParams", ["TyParams"]),
        { ...named("ann", ANN), before: " :: " },
      ],
    },
    TypeDef: keyed(
      "type",
      "type definition",
      "type",
      "type ${name} defined as ${value}",
      [
        named("name", ["Name"]),
        list("typeParams", ["TyParams"]),
        { ...named("value", ANN), before: " = " },
      ]
    ),
    NewType: keyed("type", "new type", "newtype", "new type ${name} as ${as}", [
      named("name", ["#0"]),
      { ...named("as", ["#1"]), before: " as " },
    ]),
    TyParams: {
      kind: "typeparams",
      label: "type parameters",
      describe: "type parameters ${names}",
      shows: ["<", ">"],
      slots: [filled("names", "*")],
    },

    If: keyed("if", "if", "if", "if ${test}", [
      one("test", ["#0"]),
      one("then", BLOCK),
      list("elseIfs", ["ElseIf"]),
      {
        ...list("else", ["Else"]),
        first: (s) => (/^else\b/.test(s) ? ` ${s}` : ` else: ${s}`),
      },
    ]),
    ElseIf: keyed("if", "else if", "else if", "else if ${test}", [
      one("test", ["#0"]),
      one("then", BLOCK),
    ]),
    Else: keyed("else", "else", "else", "else branch", [one("body", BLOCK)]),
    When: keyed("while", "when", "when", "when ${test}", [
      one("test", ["#0"]),
      one("body", BLOCK),
    ]),
    Ask: keyed(
      "if",
      "ask",
      "ask",
      "ask with ${branches.length|branch|branches}",
      [list("branches", ["AskBranch", "Otherwise"])]
    ),
    AskBranch: keyed("if", "branch", "|", "${test}", [
      one("test", ["#0"]),
      one("body", BLOCK),
    ]),
    Otherwise: keyed("else", "otherwise", "| otherwise", "otherwise branch", [
      one("body", BLOCK),
    ]),
    Cases: keyed("switch", "cases", "cases", "cases on ${value}", [
      named("type", ANN),
      one("value", ["#1"]),
      list("branches", ["CasesBranch", "CasesElse"]),
    ]),
    CasesBranch: keyed("case", "case", "|", "${name}", [
      named("name", ["Name"]),
      list("params", ["ParamList"]),
      one("body", BLOCK),
    ]),
    CasesElse: keyed("else", "else case", "| else", "else branch", [
      one("body", BLOCK),
    ]),
    For: keyed("for", "for", "for", "for ${iterator}", [
      one("iterator", ["#0"]),
      list("binds", ["ForBind"]),
      { ...list("returns", ["ReturnAnn"]), first: afterSign("->") },
      one("body", BLOCK),
    ]),
    ForBind: {
      kind: "binding",
      label: "loop binding",
      describe: "${binding} from ${source}",
      slots: [
        named("binding", ["Binding", "TupleBinding"]),
        { ...one("source", ["#1"]), before: " from " },
      ],
    },
    Data: keyed("class", "data definition", "data", "data ${name}", [
      named("name", ["Name"]),
      list("typeParams", ["TyParams"]),
      list("variants", ["Variant"]),
      list("sharing", ["Sharing"]),
      list("where", ["Where"]),
    ]),
    Variant: {
      kind: "variant",
      label: "variant",
      describe: "variant ${name}",
      keyword: "|",
      slots: [
        named("name", ["Name"]),
        { ...list("members", ["ParamList"]), sep: ", " },
        list("with", ["With"]),
      ],
    },
    With: keyed(
      "with",
      "with",
      "with",
      "with ${fields.length|member|members}",
      [list("fields", "*")]
    ),
    Sharing: keyed(
      "with",
      "sharing",
      "sharing",
      "sharing ${fields.length|member|members}",
      [list("fields", "*")]
    ),
    Include: keyed("import", "include", "include", "include ${source}", [
      named("source", ["Module", "ImportSpecial"]),
    ]),
    Import: keyed("import", "import", "import", "import ${source} as ${name}", [
      named("source", ["Module", "ImportSpecial"]),
      { ...named("name", ["Name"]), before: " as " },
    ]),
    ImportFrom: keyed(
      "import",
      "import from",
      "import",
      "import ${names.length|name|names} from ${source}",
      [
        filled("names", ["Name"]),
        { ...named("source", ["Module", "ImportSpecial"]), before: " from " },
      ]
    ),
    Table: keyed(
      "table",
      "table",
      "table:",
      "table with ${columns.length|column|columns} and ${rows.length|row|rows}",
      [list("columns", ["TableHeader"]), list("rows", ["TableRow"])]
    ),
    TableHeader: {
      kind: "binding",
      label: "column",
      describe: "${name}[?ann:, a ${ann}]",
      slots: [named("name", ["Name"]), ann("ann", " :: ")],
    },
    TableRow: keyed("row", "row", "row:", "row", [list("cells", "*")]),
    Check: keyed("check", "check block", "check", "check block", [
      list("title", ["String"]),
      one("body", BLOCK),
    ]),
    Examples: keyed("check", "examples block", "examples", "examples block", [
      list("title", ["String"]),
      one("body", BLOCK),
    ]),
    Test: {
      kind: "test",
      label: "test",
      describe: "test that ${left} ${op} ${rest.spaced}",
      slots: [
        one("left", ["#0"]),
        one("op", ["CheckOp"]),
        filled("rest", "*", "..."),
      ],
    },
    Refine: {
      kind: "refine",
      label: "within",
      describe: "within ${by}",
      keyword: "%",
      slots: [one("by", ["#0"])],
    },
    Because: keyed("because", "because", "because", "because ${why}", [
      one("why", ["#0"]),
    ]),

    // ---- modules ----
    Use: keyed("import", "use", "use", "use ${name} ${source}", [
      named("name", ["Name"]),
      named("source", ["Module", "ImportSpecial"]),
    ]),
    ImportSpecial: {
      kind: "import",
      label: "module source",
      describe: "${source} of ${args.length|file name|file names}",
      slots: [named("source", ["Module"]), filled("args", ["String"], '""')],
    },
    IncludeFrom: keyed(
      "import",
      "include from",
      "include",
      "include ${specs.length|name|names} from ${source}",
      [
        { ...named("source", ["Module"]), before: " from " },
        list("specs", ["Spec"]),
      ]
    ),
    Provide: keyed("import", "provide", "provide", "provide ${what}", [
      rest("what"),
    ]),
    ProvideBlock: keyed(
      "import",
      "provide block",
      "provide",
      "provide ${specs.length|name|names}",
      [
        { ...list("source", ["Module"]), before: " from " },
        list("specs", ["Spec"]),
      ]
    ),
    ProvideTypes: keyed(
      "import",
      "provide types",
      "provide-types",
      "provide types ${what}",
      [{ ...rest("what"), blank: "*" }]
    ),
    Spec: {
      kind: "spec",
      label: "provided name",
      describe: "${what} ${name}[?as: as ${as}]",
      slots: [
        list("what", ["SpecKind"]),
        named("name", ["SpecName"]),
        { ...list("as", ["Name"]), before: " as ", first: false },
        { ...list("hidden", ["Hiding"]), before: " hiding ", first: false },
      ],
    },
    Hiding: {
      kind: "spec",
      label: "hidden names",
      describe: "hiding ${names.length|name|names}",
      brackets: true,
      slots: [list("names", ["Name"])],
    },

    // ---- bindings of their own scope, and spy ----
    MultiLet: keyed(
      "block",
      "let",
      "let",
      "let with ${binds.length|definition|definitions}",
      [filled("binds", ["Let", "Var"], "___ = ..."), one("body", BLOCK)]
    ),
    Letrec: keyed(
      "block",
      "recursive let",
      "letrec",
      "recursive let with ${binds.length|definition|definitions}",
      [filled("binds", ["Let", "Var"], "___ = ..."), one("body", BLOCK)]
    ),
    TypeLet: keyed(
      "block",
      "type let",
      "type-let",
      "type let with ${binds.length|type|types}",
      [
        filled("binds", ["TypeBind", "NewType"], "___ = ___"),
        one("body", BLOCK),
      ]
    ),
    TypeBind: {
      kind: "type",
      label: "local type",
      describe: "type ${name}",
      slots: [
        named("name", ["Name"]),
        list("typeParams", ["TyParams"]),
        { ...named("value", ANN), before: " = " },
      ],
    },
    Spy: keyed("spy", "spy", "spy", "spy on ${fields.length|value|values}", [
      list("message", ["SpyMessage"]),
      { ...filled("fields", "*"), before: ": " },
    ]),
    SpyMessage: {
      kind: "message",
      label: "message",
      describe: "message ${text}",
      slots: [one("text", ["#0"])],
    },
    SpyField: {
      kind: "field",
      label: "spied value",
      describe: "${key}: ${value}",
      slots: [
        named("key", ["Prop"]),
        { ...one("value", ["#1"]), before: ": " },
      ],
    },

    // ---- tables and reactors ----
    TableSelect: keyed(
      "table",
      "select",
      "select",
      "select ${columns.length|column|columns} from ${source}",
      [
        filled("columns", ["ColumnName"]),
        { ...rest("source"), before: " from " },
      ]
    ),
    TableExtract: keyed(
      "table",
      "extract",
      "extract",
      "extract ${columns} from ${source}",
      [
        filled("columns", ["ColumnName"]),
        { ...rest("source"), before: " from " },
      ]
    ),
    TableSieve: keyed("table", "sieve", "sieve", "sieve ${source}", [
      one("source", ["#0"]),
      { ...list("using", ["Binding", "TupleBinding"]), before: " using " },
      { ...rest("test"), before: ": " },
    ]),
    TableOrder: keyed("table", "order", "order", "order ${source}", [
      rest("source"),
      { ...filled("orders", ["ColumnOrder"], "___ ascending"), before: ": " },
    ]),
    ColumnOrder: {
      kind: "order",
      label: "column order",
      describe: "${name} ${direction}",
      slots: [
        named("name", ["ColumnName"]),
        { ...one("direction", ["Direction"]), blank: "ascending" },
      ],
    },
    TableTransform: keyed(
      "table",
      "transform",
      "transform",
      "transform ${source}",
      [
        one("source", ["#0"]),
        { ...list("using", ["Binding", "TupleBinding"]), before: " using " },
        { ...list("fields", "*"), before: ": ", keepSign: true },
      ]
    ),
    TableExtend: keyed("table", "extend", "extend", "extend ${source}", [
      one("source", ["#0"]),
      { ...list("using", ["Binding", "TupleBinding"]), before: " using " },
      { ...list("fields", ["ExtendField"]), before: ": ", keepSign: true },
    ]),
    ExtendField: {
      kind: "field",
      label: "new column",
      describe: "${key}[?ann:, a ${ann}]: ${value}[?of: of ${of}]",
      slots: [
        named("key", ["Prop"]),
        ann("ann", " :: "),
        { ...rest("value"), before: ": " },
        { ...list("of", ["ColumnName"]), before: " of " },
      ],
    },
    LoadTable: keyed(
      "table",
      "load table",
      "load-table",
      "load a table with ${columns.length|column|columns}",
      [list("columns", ["TableHeader"]), list("specs", "*")]
    ),
    LoadSource: keyed("row", "source", "source:", "source ${value}", [
      one("value", ["#0"]),
    ]),
    Sanitize: keyed("row", "sanitize", "sanitize", "sanitize ${name}", [
      named("name", ["ColumnName"]),
      { ...rest("using"), before: " using " },
    ]),
    Reactor: keyed(
      "reactor",
      "reactor",
      "reactor",
      "reactor with ${fields.length|part|parts}",
      [list("fields", "*")]
    ),

    AnnApp: {
      kind: "annotation",
      label: "type application",
      describe: "${base} of ${args}",
      shows: ["<", ">"],
      slots: [named("base", ["#0"]), filled("args", "*")],
    },
    AnnArrow: {
      kind: "annotation",
      label: "function type",
      describe: "function type of ${types}",
      shows: ["->"],
      slots: [
        {
          ...list("types", "*"),
          blank: "___",
          required: (text, from) =>
            text.slice(0, from).trimEnd().endsWith("->") ? "___" : "-> ___",
          needed: arrowWithout,
        },
      ],
    },
    AnnRecord: {
      kind: "annotation",
      label: "record type",
      describe: "record type with ${fields.length|field|fields}",
      slots: [list("fields", "*")],
    },
    AnnField: {
      kind: "annotation",
      label: "field type",
      describe: "field ${key} of type ${ann}",
      slots: [named("key", ["Prop"]), { ...named("ann", ANN), before: " :: " }],
    },
    AnnTuple: {
      kind: "annotation",
      label: "tuple type",
      describe: "tuple type of ${types}",
      slots: [filled("types", "*")],
    },
    AnnPred: {
      kind: "annotation",
      label: "refinement type",
      describe: "${base} refined by ${pred}",
      slots: [
        named("base", ["#0"]),
        { ...named("pred", ["Name"]), before: "%" },
      ],
    },
  },
  blank: "...",
  lineComment: "#",
  separators: {
    args: ", ",
    params: ", ",
    items: ", ",
    fields: ", ",
    names: ", ",
    columns: ", ",
    cells: ", ",
    rows: "\n",
    specs: ", ",
    binds: ", ",
    using: ", ",
    orders: ", ",
    types: ", ",
    roots: "\n",
  },
  kindOf: (n, text) =>
    n.name === "AnnName" || n.name === "AnnDot"
      ? annFamily(text.slice(n.from, n.to))
      : undefined,
  emptyChange,
  statementSlots: ["body", "roots"],
  explain: explainPyret,
  separatorFor: lineSeparator(),
  templates: {
    variable: { text: "${name|x} = ${value}", kind: "assign", stmt: true },
    function: {
      text: "fun ${name|f}(${param|x}):\n  ${body}\nend",
      kind: "function",
      stmt: true,
    },
    lambda: {
      text: "lam(${param|x}): ${body} end",
      kind: "function",
    },
    call: { text: "${func}(${arg})", kind: "call" },
    "if-else": {
      text: "if ${test}:\n  ${then}\nelse:\n  ${else}\nend",
      kind: "if",
      stmt: true,
    },
    if: { text: "if ${test}:\n  ${then}\nend", kind: "if", stmt: true },
    cases: {
      text: "cases(${type|Any}) ${value}:\n  | ${pattern|empty} => ${body}\n  | else => ${other}\nend",
      kind: "switch",
      stmt: true,
    },
    data: {
      text: "data ${name|D}:\n  | ${variant|v}\nend",
      kind: "class",
      stmt: true,
    },
    table: {
      text: "table: ${column|a}, ${other|b}\n  row: ${x}, ${y}\nend",
      kind: "table",
      stmt: true,
    },
    import: {
      text: "import ${module|m} as ${name|M}",
      kind: "import",
      stmt: true,
    },
    when: { text: "when ${test}:\n  ${body}\nend", kind: "while", stmt: true },
    for: {
      text: "for each(${item|x} from ${items}):\n  ${body}\nend",
      kind: "for",
      stmt: true,
    },
    check: { text: "check:\n  ${test}\nend", kind: "check", stmt: true },
    number: { text: "0", kind: "literal" },
    string: { text: '"text"', kind: "literal" },
    list: { text: "[list: ${a}, ${b}]", kind: "array" },
  },
};

export const pyret = lezerLanguage(pyretParser, pyretTable);
