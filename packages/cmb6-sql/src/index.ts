// SQL blocks from a grammar of our own (sql.grammar; CodeMirror's SQL grammar has no clauses or expressions to make blocks of).
// Raw trees: spec/constructs.test.ts.
import type { SyntaxNode, SyntaxNodeRef } from "@lezer/common";
import sqlCss from "./sql.css";
import {
  leaf,
  list,
  one,
  rows,
  lezerLanguage,
  BlockRow,
  BlockTable,
  statementsCss,
} from "@bootstrapworld/cm6-blocks";
import { parser } from "./parser";
import { semicolonChanges, STATEMENTS, unterminated } from "./semicolons";
/** a list that has to hold something: deleting all of it leaves the blank, or `blank` where a name alone would not do */
const items = (name: string, take: string[] | "*", blank?: string) => ({
  ...list(name, take),
  required: true,
  ...(blank ? { blank } : {}),
});

/** the clauses that the others of a query cannot do without: its `SELECT`, and the `FROM` of a `JOIN` */
const ofQuery: NonNullable<
  NonNullable<BlockRow["slots"]>[number]["needed"]
> = ({ node, next }) =>
  node.rowKey === "SelectClause"
    ? "SELECT ___"
    : node.rowKey === "FromClause" && next?.kind === "join"
      ? "FROM ___"
      : undefined;

/** a statement or subquery: its clauses */
const query = (
  kind: string,
  label: string,
  more?: Partial<BlockRow>
): BlockRow => ({
  kind,
  label,
  describe: `${label}: \${clauses.describe}`,
  slots: [{ ...items("clauses", "*", "SELECT ___"), needed: ofQuery }],
  ...more,
});

/** a clause that is a keyword and a condition */
const condition = (keyword: string, label: string): BlockRow => ({
  kind: "clause",
  label,
  keyword,
  describe: `${keyword.toLowerCase()} \${condition.describe}`,
  slots: [one("condition", ["#0"])],
});

/** a clause that is a keyword and a comma list */
const listed = (keyword: string, label: string, name: string): BlockRow => ({
  kind: "clause",
  label,
  keyword,
  describe: `${keyword.toLowerCase()} \${${name}.and}`,
  slots: [items(name, "*")],
  lastComment: true,
});

const join = (keyword: string): BlockRow => ({
  kind: "join",
  label: keyword.toLowerCase(),
  keyword,
  describe: `${keyword.toLowerCase()} \${table.describe}[?on:, on \${on.describe}][?using:, using \${using}]`,
  slots: [
    one("table", ["#0"]),
    { ...list("on", ["@after:On"]), before: " ON " },
    { ...list("using", ["@after:Using"]), before: " USING ", first: false },
  ],
});

/** parts that follow one another: `a + b`, `x IS NOT NULL` */
const parts = (kind: string, label: string): BlockRow => ({
  kind,
  label,
  describe: "${parts.spaced}",
  slots: [{ ...items("parts", "*"), operands: true }],
});

export const sqlTable: BlockTable = {
  lang: "sql",
  // (the stylesheet draws it at the end of a `CASE`)
  quiet: ["END"],
  syntax: {
    pairs: { quotes: "'\"" },
    blockComment: ["/*", "*/"],
    strings: "'\"",
    multiline: "'",
  },
  lineComment: "--",
  adjustChanges: semicolonChanges,
  damaged: (node: SyntaxNodeRef) =>
    STATEMENTS.has(node.name) && unterminated(node.node),
  explain: (text, from, to) =>
    /^\s*(select|insert|update|delete|create|drop)\b/i.test(
      text.slice(from, to)
    ) && !text.slice(from, to).trimEnd().endsWith(";")
      ? "Put a ; at the end of this statement, before the next one."
      : undefined,
  css: statementsCss + sqlCss,
  nodes: {
    Number: { ...leaf("literal", "number"), dataType: "number" },
    String: { ...leaf("literal", "string"), dataType: "string" },
    Boolean: { ...leaf("literal", "boolean"), dataType: "boolean" },
    Null: leaf("literal", "null"),
    Identifier: { ...leaf("literal", "name"), dataType: "symbol" },
    QuotedIdentifier: { ...leaf("literal", "quoted name"), dataType: "symbol" },
    QualifiedName: { ...leaf("literal", "column name"), dataType: "symbol" },
    FunctionName: { ...leaf("literal", "function name"), dataType: "symbol" },
    TypeName: leaf("type", "type"),
    Star: leaf("literal", "all columns"),
    Distinct: leaf("keyword", "distinct"),
    All: leaf("keyword", "all"),
    SortOrder: leaf("keyword", "sort order"),
    IfExists: leaf("keyword", "if exists"),
    IfNotExists: leaf("keyword", "if not exists"),
    ...rows(["ArithOp", "CompareOp", "LogicOp"], leaf("operator", "operator")),
    ...rows(["LikeOp", "InOp", "IsOp"], leaf("operator", "test")),
    BetweenOp: { ...leaf("operator", "test"), blank: "BETWEEN" },
    PrimaryKey: leaf("constraint", "primary key"),
    NotNull: leaf("constraint", "not null"),
    NullAllowed: leaf("constraint", "null allowed"),
    UniqueConstraint: leaf("constraint", "unique"),
    ReferencesConstraint: leaf("constraint", "references"),
    TableConstraint: leaf("constraint", "table constraint"),
    LineComment: { ...leaf("comment", "comment"), topLevelOnly: true },
    BlockComment: { ...leaf("comment", "comment"), topLevelOnly: true },

    SelectStatement: query("query", "query"),
    Subquery: query("subquery", "subquery", { brackets: true }),
    SelectClause: {
      kind: "clause",
      label: "select clause",
      keyword: "SELECT",
      describe: "select [?quantifier:${quantifier} ]${columns.and}",
      slots: [list("quantifier", ["Distinct", "All"]), items("columns", "*")],
      lastComment: true,
    },
    FromClause: listed("FROM", "from clause", "tables"),
    JoinClause: join("JOIN"),
    InnerJoin: join("INNER JOIN"),
    LeftJoin: join("LEFT JOIN"),
    LeftOuterJoin: join("LEFT OUTER JOIN"),
    RightJoin: join("RIGHT JOIN"),
    RightOuterJoin: join("RIGHT OUTER JOIN"),
    FullJoin: join("FULL JOIN"),
    FullOuterJoin: join("FULL OUTER JOIN"),
    CrossJoin: join("CROSS JOIN"),
    WhereClause: condition("WHERE", "where clause"),
    HavingClause: condition("HAVING", "having clause"),
    GroupByClause: listed("GROUP BY", "group by clause", "columns"),
    OrderByClause: listed("ORDER BY", "order by clause", "items"),
    LimitClause: {
      kind: "clause",
      label: "limit clause",
      keyword: "LIMIT",
      describe: "limit ${count}[?offset:, offset ${offset}]",
      slots: [
        one("count", ["#0"]),
        { ...list("offset", ["@after:Offset"]), before: " OFFSET " },
      ],
    },
    OrderItem: {
      kind: "order",
      label: "sort",
      describe: "${expr.describe} ${order}",
      slots: [one("expr", ["#0"]), list("order", ["SortOrder"])],
    },
    Alias: {
      kind: "alias",
      label: "alias",
      describe: "${expr.describe} as ${name}",
      slots: [
        one("expr", ["#0"]),
        // (`price p`: the word may be left out)
        { ...one("name", ["#1"]), before: " AS ", or: ["AS"] },
      ],
    },

    InsertStatement: {
      kind: "insert",
      label: "insert statement",
      keyword: "INSERT INTO",
      describe:
        "insert into ${table}[?columns:, ${columns.describe}]: ${source.describe}",
      slots: [
        one("table", ["#0"]),
        list("columns", ["ColumnList"]),
        { ...items("source", "*", "VALUES (___)"), needed: ofQuery },
      ],
    },
    ColumnList: {
      kind: "column-list",
      label: "column list",
      brackets: true,
      describe: "columns ${columns.and}",
      slots: [items("columns", "*")],
    },
    ValuesClause: {
      kind: "clause",
      label: "values clause",
      keyword: "VALUES",
      describe: "values ${rows.describe}",
      slots: [items("rows", "*", "(___)")],
    },
    Row: {
      kind: "row",
      label: "row",
      brackets: true,
      describe: "row of ${values.and}",
      slots: [items("values", "*")],
      blank: "(___)",
    },
    UpdateStatement: {
      kind: "update",
      label: "update statement",
      keyword: "UPDATE",
      describe: "update ${table}: ${clauses.describe}",
      slots: [
        one("table", ["#0"]),
        {
          ...items("clauses", "*", "SET ___ = ___"),
          needed: ({ node }) =>
            node.rowKey === "SetClause" ? "SET ___ = ___" : undefined,
        },
      ],
    },
    SetClause: {
      kind: "clause",
      label: "set clause",
      keyword: "SET",
      describe: "set ${assignments.describe}",
      slots: [items("assignments", "*", "___ = ___")],
      lastComment: true,
    },
    Assignment: {
      kind: "assignment",
      label: "assignment",
      describe: "${column} to ${value.describe}",
      slots: [
        one("column", ["#0"]),
        { ...one("value", ["#1"]), before: " = " },
      ],
    },
    DeleteStatement: {
      kind: "delete",
      label: "delete statement",
      keyword: "DELETE FROM",
      describe: "delete from ${table}[?clauses:, ${clauses.describe}]",
      slots: [one("table", ["#0"]), list("clauses", "*")],
    },
    CreateTableStatement: {
      kind: "create-table",
      label: "create table statement",
      keyword: "CREATE TABLE",
      describe:
        "create table ${name} with ${columns.length|definition|definitions}",
      slots: [
        list("option", ["IfNotExists"]),
        one("name", ["#0", "#1"]),
        items(
          "columns",
          ["ColumnDefinition", "TableConstraint"],
          "___ INTEGER"
        ),
      ],
    },
    ColumnDefinition: {
      kind: "column",
      label: "column definition",
      describe:
        "column ${name}, ${type}[?constraints:, ${constraints.describe}]",
      slots: [
        one("name", ["#0"]),
        one("type", ["TypeName"]),
        list("constraints", "*"),
      ],
    },
    DefaultConstraint: {
      kind: "constraint",
      label: "default",
      keyword: "DEFAULT",
      describe: "default ${value.describe}",
      slots: [one("value", ["#0"])],
    },
    CheckConstraint: {
      kind: "constraint",
      label: "check",
      keyword: "CHECK",
      describe: "check ${condition.describe}",
      slots: [one("condition", ["#0"])],
    },
    DropTableStatement: {
      kind: "drop-table",
      label: "drop table statement",
      keyword: "DROP TABLE",
      describe: "drop table [?option:if it exists, ]${name}",
      slots: [list("option", ["IfExists"]), one("name", ["#0", "#1"])],
    },

    BinaryExpression: parts("binary", "operation"),
    UnaryExpression: parts("unary", "signed value"),
    IsExpression: parts("test", "null test"),
    InExpression: parts("test", "membership test"),
    BetweenExpression: {
      kind: "between",
      label: "range test",
      describe:
        "${value.describe} ${test} ${low.describe} and ${high.describe}",
      slots: [
        one("value", ["#0"]),
        one("test", ["BetweenOp"]),
        one("low", ["#2"]),
        { ...one("high", ["#3"]), before: " AND " },
      ],
    },
    NotExpression: {
      kind: "not",
      label: "not",
      keyword: "NOT",
      describe: "not ${operand.describe}",
      slots: [one("operand", ["#0"])],
    },
    ParenthesizedExpression: {
      kind: "paren",
      label: "parentheses",
      brackets: true,
      describe: "${expr.describe} in parentheses",
      slots: [one("expr", ["#0"])],
    },
    ExistsExpression: {
      kind: "exists",
      label: "exists test",
      keyword: "EXISTS",
      describe: "exists ${query.describe}",
      slots: [{ ...one("query", ["#0"]), blank: "(SELECT ___)" }],
    },
    CallExpression: {
      kind: "call",
      label: "function call",
      describe: "${func} of [?quantifier:distinct ]${args.and}",
      slots: [
        one("func", ["FunctionName"]),
        list("quantifier", ["Distinct"]),
        list("args", "*"),
      ],
    },
    CaseExpression: {
      kind: "case",
      label: "case",
      keyword: "CASE",
      describe:
        "case [?operand:of ${operand}, ]${whens.describe}[?else:, ${else.describe}]",
      slots: [
        list("operand", ["@before:WhenClause"]),
        items("whens", ["WhenClause"], "WHEN ___ THEN ___"),
        list("else", ["ElseClause"]),
      ],
    },
    WhenClause: {
      kind: "when",
      label: "when",
      keyword: "WHEN",
      describe: "when ${condition.describe} then ${result.describe}",
      slots: [
        one("condition", ["#0"]),
        { ...one("result", ["#1"]), before: " THEN " },
      ],
    },
    ElseClause: {
      kind: "else",
      label: "else",
      keyword: "ELSE",
      describe: "otherwise ${value.describe}",
      slots: [one("value", ["#0"])],
    },
  },
  // (each kind of join is a row of its own, so that it is drawn and read as what it is)
  kindOf: (n: SyntaxNode) => {
    if (n.name !== "JoinClause") return undefined;
    const type = n.getChild("JoinType");
    const outer = type?.getChild("Outer") ? "Outer" : "";
    return type ? `${type.firstChild!.name}${outer}Join` : undefined;
  },
  separators: {
    columns: ", ",
    tables: ", ",
    items: ", ",
    rows: ", ",
    values: ", ",
    assignments: ", ",
    args: ", ",
    parts: " ",
    constraints: " ",
    clauses: " ",
    source: " ",
    whens: " ",
    roots: "\n",
  },
  // (a list whose items stand on lines of their own goes on doing so)
  separatorFor: (slot, text) => {
    const lines = /^(columns|tables|items|rows|values|assignments)$/.test(
      slot.name
    );
    if (!lines && !/^(clauses|source|whens)$/.test(slot.name)) return undefined;
    if (!slot.nodes.length) return undefined;
    const first = slot.nodes[0].from;
    const last = slot.nodes[slot.nodes.length - 1].from;
    if (!text.slice(first, last).includes("\n")) return undefined;
    const at = text.lastIndexOf("\n", last - 1) + 1;
    const indent = /^[ \t]*/.exec(text.slice(at, last))![0];
    return (lines ? ",\n" : "\n") + indent;
  },
  statementSlots: ["roots"],
  templates: {
    select: {
      text: "SELECT ${column|*} FROM ${table|students};",
      kind: "query",
      stmt: true,
    },
    insert: {
      text: "INSERT INTO ${table|students} (${column|name}) VALUES (${value|'Ada'});",
      kind: "insert",
      stmt: true,
    },
    update: {
      text: "UPDATE ${table|students} SET ${column|age} = ${value|13} WHERE ${condition|id = 1};",
      kind: "update",
      stmt: true,
    },
    delete: {
      text: "DELETE FROM ${table|students} WHERE ${condition|id = 1};",
      kind: "delete",
      stmt: true,
    },
    "create-table": {
      text: "CREATE TABLE ${name|students} (\n  id INTEGER PRIMARY KEY,\n  name VARCHAR(50)\n);",
      kind: "create-table",
      stmt: true,
    },
    "drop-table": {
      text: "DROP TABLE ${name|students};",
      kind: "drop-table",
      stmt: true,
    },
    where: { text: "WHERE ${condition|age > 12}", kind: "clause" },
    "order-by": { text: "ORDER BY ${column|name}", kind: "clause" },
    comparison: { text: "${left|age} = ${right|1}", kind: "binary" },
    call: { text: "COUNT(${arg|*})", kind: "call" },
  },
};
export { parser as sqlParser };
export const sql = lezerLanguage(parser as never, sqlTable);

export { sqlEs } from "./spanish";
