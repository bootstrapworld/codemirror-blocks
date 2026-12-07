/**
 * Python's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Python table, code
 * `es`: `withLocales(pythonTable, { es: pythonEs })`. Parse errors stay in English.
 */
import type { Locale } from "../lezer";
import { spanishTableWords } from "./words-es";

const L = (label: string, describe?: string) => ({ label, describe });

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
    BinaryExpression: L("operación", "${left} ${rest}"),
    UnaryExpression: L("operación unaria"),
    AssignStatement: L("asignación", "asignar ${value} a ${target}"),
    UpdateStatement: L("actualización"),
    DefaultParam: L("parámetro por defecto", "${name} igual a ${value}"),
    PassStatement: L("pass"),
    BreakStatement: L("break"),
    ContinueStatement: L("continue"),
    Comment: L("comentario"),
    ClassDefinition: L("clase", "clase ${name}"),
    LambdaExpression: L("lambda"),
    MemberExpression: L("miembro", "${property} de ${object}"),
    Index: L("índice"),
    ReturnStatement: L("retorno", "devolver ${value}"),
    FunctionDefinition: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}"
    ),
    IfStatement: L("si", "si ${test}"),
    Branch: L("rama", "${keyword} ${head}"),
    Entry: L("entrada", "${key} para ${value}"),
    WhileStatement: L("mientras", "mientras ${test}"),
    ForStatement: L("bucle for-in"),
    TryStatement: L("try"),
    RaiseStatement: L("raise"),
    WithStatement: L("with"),
    DecoratedStatement: L("definición decorada"),
    Decorator: L("decorador"),
    Kw: L("palabra clave"),
    AssertStatement: L("assert"),
    DeleteStatement: L("borrar"),
    ScopeStatement: L("declaración de alcance"),
    ContinuedString: L("cadena"),
    DictionaryExpression: L("diccionario"),
    TupleExpression: L("tupla"),
    ArrayComprehensionExpression: L("lista por comprensión"),
    ConditionalExpression: L("condicional"),
    YieldStatement: L("yield"),
    ImportStatement: L("importación", "importar ${names}"),
    FromImport: L(
      "importación desde",
      "desde ${module} importar ${names.length|nombre|nombres}"
    ),
    Alias: L("nombre", "${name} ${alias}"),
    ImportName: L("nombre"),
    Body: L("cuerpo"),
    ExpressionStatement: L("instrucción"),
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
  },
  words: spanishTableWords,
};
