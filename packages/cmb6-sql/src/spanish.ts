/**
 * SQL's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the SQL table, code `es`:
 * `withLocales(sqlTable, { es: sqlEs })`. SQL's keywords stay as they are written; parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";
const join = (label: string) =>
  L(
    label,
    `${label} \${table.describe}[?on:, con la condición \${on.describe}][?using:, usando \${using}]`
  );

export const sqlEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    Boolean: L("booleano"),
    Null: L("nulo"),
    Identifier: L("nombre"),
    QuotedIdentifier: L("nombre entre comillas"),
    QualifiedName: L("nombre de columna"),
    FunctionName: L("nombre de función"),
    TypeName: L("tipo"),
    Star: L("todas las columnas"),
    Distinct: L("distintos"),
    All: L("todos"),
    SortOrder: L("sentido del orden"),
    IfExists: L("si existe"),
    IfNotExists: L("si no existe"),
    ...rows(["ArithOp", "CompareOp", "LogicOp"], L("operador")),
    ...rows(["LikeOp", "InOp", "IsOp", "BetweenOp"], L("prueba")),
    PrimaryKey: L("clave primaria"),
    NotNull: L("no nulo"),
    NullAllowed: L("admite nulo"),
    UniqueConstraint: L("único"),
    ReferencesConstraint: L("referencia"),
    TableConstraint: L("restricción de tabla"),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),

    SelectStatement: L("consulta", "consulta: ${clauses.describe}"),
    Subquery: L("subconsulta", "subconsulta: ${clauses.describe}"),
    SelectClause: L(
      "cláusula select",
      "seleccionar [?quantifier:${quantifier} ]${columns.and}"
    ),
    FromClause: L("cláusula from", "de ${tables.and}"),
    JoinClause: join("unión"),
    InnerJoin: join("unión interna"),
    LeftJoin: join("unión izquierda"),
    LeftOuterJoin: join("unión externa izquierda"),
    RightJoin: join("unión derecha"),
    RightOuterJoin: join("unión externa derecha"),
    FullJoin: join("unión completa"),
    FullOuterJoin: join("unión externa completa"),
    CrossJoin: join("unión cruzada"),
    WhereClause: L("cláusula where", "donde ${condition.describe}"),
    HavingClause: L("cláusula having", "con ${condition.describe}"),
    GroupByClause: L("cláusula group by", "agrupar por ${columns.and}"),
    OrderByClause: L("cláusula order by", "ordenar por ${items.and}"),
    LimitClause: L(
      "cláusula limit",
      "límite ${count}[?offset:, saltando ${offset}]"
    ),
    OrderItem: L("orden", "${expr.describe} ${order}"),
    Alias: L("alias", "${expr.describe} como ${name}"),

    InsertStatement: L(
      "instrucción insert",
      "insertar en ${table}[?columns:, ${columns.describe}]: ${source.describe}"
    ),
    ColumnList: L("lista de columnas", "columnas ${columns.and}"),
    ValuesClause: L("cláusula values", "valores ${rows.describe}"),
    Row: L("fila", "fila de ${values.and}"),
    UpdateStatement: L(
      "instrucción update",
      "actualizar ${table}: ${clauses.describe}"
    ),
    SetClause: L("cláusula set", "asignar ${assignments.describe}"),
    Assignment: L("asignación", "${column} a ${value.describe}"),
    DeleteStatement: L(
      "instrucción delete",
      "borrar de ${table}[?clauses:, ${clauses.describe}]"
    ),
    CreateTableStatement: L(
      "instrucción create table",
      "crear la tabla ${name} con ${columns.length|definición|definiciones}"
    ),
    ColumnDefinition: L(
      "definición de columna",
      "columna ${name}, ${type}[?constraints:, ${constraints.describe}]"
    ),
    DefaultConstraint: L("valor por defecto", "por defecto ${value.describe}"),
    CheckConstraint: L("comprobación", "comprobar ${condition.describe}"),
    DropTableStatement: L(
      "instrucción drop table",
      "eliminar la tabla [?option:si existe, ]${name}"
    ),

    BinaryExpression: L("operación", "${parts.spaced}"),
    UnaryExpression: L("valor con signo", "${parts.spaced}"),
    IsExpression: L("prueba de nulo", "${parts.spaced}"),
    InExpression: L("prueba de pertenencia", "${parts.spaced}"),
    BetweenExpression: L(
      "prueba de intervalo",
      "${value.describe} ${test} ${low.describe} y ${high.describe}"
    ),
    NotExpression: L("negación", "no ${operand.describe}"),
    ParenthesizedExpression: L(
      "paréntesis",
      "${expr.describe} entre paréntesis"
    ),
    ExistsExpression: L("prueba de existencia", "existe ${query.describe}"),
    CallExpression: L(
      "llamada a función",
      "${func} de [?quantifier:distintos ]${args.and}"
    ),
    CaseExpression: L(
      "caso",
      "caso [?operand:de ${operand}, ]${whens.describe}[?else:, ${else.describe}]"
    ),
    WhenClause: L(
      "cuando",
      "cuando ${condition.describe} entonces ${result.describe}"
    ),
    ElseClause: L("si no", "si no ${value.describe}"),
  },
  words: spanishTableWords,
};
