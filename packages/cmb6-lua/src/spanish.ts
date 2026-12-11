/**
 * Lua's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Lua table, code `es`:
 * `withLocales(luaTable, { es: luaEs })`. Parse errors stay in English.
 */
import { spanishTableWords, type Locale } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });
const rows = (names: string[], label: string) =>
  Object.fromEntries(names.map((n) => [n, L(label)]));

const statements = "${body.length|instrucción|instrucciones}";
const body = (label: string) => L(label, statements);
const params = "con ${params.length|parámetro|parámetros}";

export const luaEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    LongString: L("cadena larga"),
    InterpString: L("cadena interpolada"),
    Boolean: L("booleano"),
    Nil: L("nil"),
    Identifier: L("nombre"),
    DefName: L("nombre"),
    FieldName: L("nombre de campo"),
    FunctionName: L("nombre de función"),
    VarArgExpression: L("argumentos extra"),
    VarArg: L("parámetros extra"),
    Type: L("tipo"),
    TypePack: L("lista de tipos"),
    Generics: L("parámetros de tipo"),
    ...rows(
      ["ArithOp", "ConcatOp", "CompareOp", "LogicOp", "LengthOp", "CompoundOp"],
      "operador"
    ),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),
    TailComment: L("comentario"),

    TypedName: L("nombre con tipo", "${name}, de tipo ${type}"),
    LocalDeclaration: L(
      "variable local",
      "local ${names}[?value:, con valor ${value}]"
    ),
    Assignment: L("asignación", "asignar ${value} a ${targets}"),
    CompoundAssignment: L("actualización", "${target} ${op} ${value}"),

    FunctionDeclaration: L("función", `función \${name} ${params}`),
    LocalFunction: L("función local", `función local \${name} ${params}`),
    FunctionExpression: L("función como valor", `función ${params}`),
    Block: body("cuerpo"),

    IfStatement: L("si", "si ${test}[?else:, con si no]"),
    ThenBlock: body("entonces"),
    ElseifClause: L("si no, si", "si no, si ${test}"),
    ElseBlock: body("si no"),
    WhileStatement: L("bucle while", "mientras ${test}: ${body.describe}"),
    DoBlock: body("cuerpo del bucle"),
    DoStatement: L("bloque do", "do: ${body.describe}"),
    RepeatStatement: L("bucle repeat", "repetir hasta que ${test}"),
    RepeatBlock: body("cuerpo repetido"),
    NumericFor: L(
      "bucle con contador",
      "para ${var} desde ${from} hasta ${to}[?step:, con paso ${step}]: ${body.describe}"
    ),
    GenericFor: L(
      "bucle for-in",
      "para ${names} en ${values}: ${body.describe}"
    ),
    BreakStatement: L("break"),
    ContinueStatement: L("continue"),
    ReturnStatement: L("devolver", "devolver[?values: ${values}]"),
    TypeAlias: L("tipo", "tipo ${name}: ${type}"),

    MemberExpression: L("propiedad", "${field} de ${object}"),
    IndexExpression: L("índice", "${object} en ${index}"),
    CallExpression: L(
      "llamada",
      "llamada a ${func} con ${args.length|argumento|argumentos}"
    ),
    MethodCall: L(
      "llamada a método",
      "llamada a ${method} de ${object} con ${args.length|argumento|argumentos}"
    ),
    ParenthesizedExpression: L(
      "paréntesis",
      "${value.describe} entre paréntesis"
    ),
    TableConstructor: L("tabla", "tabla con ${fields.length|campo|campos}"),
    NamedField: L("campo con nombre", "${key} con valor ${value}"),
    KeyedField: L("campo con clave", "clave ${key} con valor ${value}"),
    BinaryExpression: L("operación", "${left} ${rest.spaced}"),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    CastExpression: L("conversión de tipo", "${value} como ${type}"),
    IfExpression: L("valor condicional", "${then} si ${test}, si no ${else}"),
    ElseifExpression: L("valor de si no, si", "si no, si ${test}, ${then}"),
  },
  words: spanishTableWords,
};
