/**
 * Python's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Python table, code
 * `es`: `withLocales(pythonTable, { es: pythonEs })`. Parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";

const comprehension = (label: string) =>
  L(label, `${label} con \${parts.length|parte|partes}`);

export const pythonEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    VariableName: L("nombre"),
    PropertyName: L("propiedad"),
    Ellipsis: L("hueco"),
    Boolean: L("booleano"),
    None: L("ninguno"),
    ArithOp: L("operador"),
    CompareOp: L("operador"),
    UpdateOp: L("operador"),
    KwOp: L("operador"),
    BinaryExpression: L("operación", "${left} ${rest.spaced}"),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    AssignStatement: L("asignación", "asignar ${value} a ${target}"),
    ChainedAssignment: L("asignación", "asignar ${value} a ${targets.and}"),
    TargetGroup: L("destinos", "${items.and}"),
    TypedAssignment: L(
      "asignación",
      "asignar ${value} a ${target}, de tipo ${annotation}"
    ),
    Declaration: L("declaración", "declarar ${target}, de tipo ${annotation}"),
    UpdateStatement: L("actualización", "${target} ${op} ${value}"),
    DefaultParam: L(
      "parámetro por defecto",
      "${name}[?annotation:, de tipo ${annotation},] igual a ${value}"
    ),
    TypedParam: L("parámetro", "parámetro ${name}, de tipo ${annotation}"),
    Starred: L("valor con asterisco", "asterisco ${value}"),
    DoubleStarred: L("valor con dos asteriscos", "dos asteriscos ${value}"),
    PassStatement: L("pass"),
    BreakStatement: L("break"),
    ContinueStatement: L("continue"),
    Comment: L("comentario"),
    ClassDefinition: L("clase", "clase ${name}"),
    LambdaExpression: L(
      "lambda",
      "lambda con ${params.length|parámetro|parámetros}: ${body.describe}"
    ),
    MemberExpression: L("miembro", "${property} de ${object}"),
    Index: L("índice", "${object} en la posición ${index}"),
    Slice: L("corte", "${object} en ${index.colons| dos puntos |}"),
    SliceColon: L("dos puntos"),
    ReturnStatement: L("retorno", "devolver ${value}"),
    FunctionDefinition: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}"
    ),
    TypedFunction: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}, devuelve ${returns}"
    ),
    IfStatement: L("si", "si ${test}"),
    Branch: L("rama", "${keyword} ${head.spaced}"),
    Entry: L("entrada", "${key} para ${value}"),
    WhileStatement: L("mientras", "mientras ${test}"),
    ForStatement: L(
      "bucle for-in",
      "para cada ${var} en ${iterable}: ${body.describe}"
    ),
    TryStatement: L(
      "try",
      "intentar: ${body.describe}[?rest:, ${rest.length|cláusula|cláusulas}]"
    ),
    RaiseStatement: L("raise", "lanzar[?value: ${value.joined| from |}]"),
    WithStatement: L("with", "con ${items.aliased}: ${body.describe}"),
    DecoratedStatement: L(
      "definición decorada",
      "${definition.describe}, con ${decorators.length|decorador|decoradores}"
    ),
    Decorator: L("decorador", "decorador ${value}"),
    Kw: L("palabra clave"),
    AssertStatement: L("assert", "afirmar ${value}"),
    DeleteStatement: L("borrar", "borrar ${targets.and}"),
    ScopeStatement: L("declaración de alcance", "${keyword} ${names.and}"),
    ContinuedString: L("cadena"),
    DictionaryExpression: L(
      "diccionario",
      "diccionario con ${items.length|entrada|entradas}"
    ),
    TupleExpression: L("tupla", "tupla de ${items.length|elemento|elementos}"),
    ArrayComprehensionExpression: comprehension("lista por comprensión"),
    SetExpression: L(
      "conjunto",
      "conjunto de ${elements.length|elemento|elementos}"
    ),
    SetComprehensionExpression: comprehension("conjunto por comprensión"),
    DictionaryComprehensionExpression: comprehension(
      "diccionario por comprensión"
    ),
    ComprehensionExpression: comprehension("expresión generadora"),
    NamedExpression: L("expresión de asignación", "asignar ${value} a ${name}"),
    AwaitExpression: L("await", "esperar ${value}"),
    YieldFrom: L("yield from", "producir desde ${value}"),
    ConditionalExpression: L("condicional", "condicional: ${parts.spaced}"),
    YieldStatement: L("yield", "producir[?value: ${value}]"),
    ImportStatement: L("importación", "importar ${names}"),
    FromImport: L(
      "importación desde",
      "desde ${module} importar ${names.length|nombre|nombres}"
    ),
    Alias: L("nombre", "${name}[?alias: como ${alias}]"),
    ImportName: L("nombre"),
    Body: L("cuerpo", "${body.length|instrucción|instrucciones}"),
    ExpressionStatement: L("instrucción", "${expr.describe}"),
    CallExpression: L(
      "llamada",
      "llamada a ${func} con ${args.length|argumento|argumentos}"
    ),
    FormatString: L(
      "cadena formateada",
      "cadena formateada con ${parts.length|parte|partes}"
    ),
    ArrayExpression: L(
      "lista",
      "lista de ${elements.length|elemento|elementos}"
    ),
    BitOp: L("operador"),
    UpdateStatementMany: L("actualización", "${target} ${op} ${value}"),
    KeywordArgument: L("argumento con nombre", "${name} igual a ${value}"),
    TypeParam: L(
      "parámetro de tipo",
      "parámetro de tipo ${name}, de tipo ${annotation}"
    ),
    TypeDefinition: L("definición de tipo", "el tipo ${name} es ${value}"),
    GenericTypeDefinition: L(
      "definición de tipo",
      "el tipo ${name} es ${value}"
    ),
    GenericClassDefinition: L("clase", "clase ${name}"),
    ReturnStatementMany: L("retorno", "devolver ${value}"),
    GenericFunctionDefinition: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}"
    ),
    GenericTypedFunction: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}, devuelve ${returns}"
    ),
    WhileStatementElse: L("mientras", "mientras ${test}, ${rest.describe}"),
    ForStatementElse: L(
      "bucle for-in",
      "para cada ${var} en ${iterable}: ${body.describe}, ${rest.describe}"
    ),
    ForStatementMany: L(
      "bucle for-in",
      "para cada ${var} en ${iterable}: ${body.describe}"
    ),
    ForStatementManyElse: L(
      "bucle for-in",
      "para cada ${var} en ${iterable}: ${body.describe}, ${rest.describe}"
    ),
    MatchStatement: L(
      "match",
      "comparar ${subject}: ${rest.length|caso|casos}"
    ),
    MatchClause: L("caso", "caso ${pattern.and}: ${body.describe}"),
    GuardedClause: L(
      "caso",
      "caso ${pattern.and} si ${guard}: ${body.describe}"
    ),
    ...rows(
      [
        "LiteralPattern",
        "CapturePattern",
        "OrPattern",
        "AsPattern",
        "SequencePattern",
        "MappingPattern",
        "ClassPattern",
        "AttributePattern",
        "StarPattern",
      ],
      L("patrón")
    ),
    DecoratorCall: L(
      "decorador",
      "decorador ${value} con ${args.length|argumento|argumentos}"
    ),
  },
  words: spanishTableWords,
};
