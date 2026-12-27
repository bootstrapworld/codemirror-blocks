/**
 * JavaScript's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the JavaScript table,
 * code `es`: `withLocales(javascriptTable, { es: javascriptEs })`. Parse errors stay in English.
 */
import {
  rowWords as L,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";

export const javascriptEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    VariableName: L("nombre"),
    VariableDefinition: L("nombre"),
    PropertyName: L("propiedad"),
    PropertyDefinition: L("propiedad"),
    BooleanLiteral: L("booleano"),
    this: L("this"),
    null: L("nulo"),
    ArithOp: L("operador"),
    CompareOp: L("operador"),
    LogicOp: L("operador"),
    UpdateOp: L("operador"),
    KwOp: L("operador"),
    BinaryExpression: L("operación", "${left} ${rest.spaced}"),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    AssignmentExpression: L("asignación", "asignar ${value} a ${target}"),
    UpdateAssign: L("actualización", "${target} ${op} ${value}"),
    VariableDeclaration: L(
      "declaración",
      "declarar ${name} como ${value}[?rest:, ${rest.describe}]"
    ),
    Declarator: L("variable", "${name} como ${value}"),
    FunctionDeclaration: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}"
    ),
    ReturnStatement: L("retorno", "devolver ${value}"),
    IfStatement: L("si", "si ${test}"),
    WhileStatement: L("mientras", "mientras ${test}"),
    ForOf: L(
      "bucle for-of",
      "para cada ${var} de ${iterable}: ${body.describe}"
    ),
    ForStatement: L(
      "bucle for",
      "bucle for[?parts: sobre ${parts.header}]: ${body.describe}"
    ),
    ForIn: L("bucle for-in", "para cada ${var} en ${object}: ${body.describe}"),
    DoStatement: L("do-while", "hacer ${body.describe}, mientras ${test}"),
    ClassDeclaration: L("clase", "clase ${name}"),
    ClassBody: L("cuerpo de clase", "${body.length|miembro|miembros}"),
    MethodDeclaration: L(
      "método",
      "método ${name} con ${params.length|parámetro|parámetros}"
    ),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),
    ThrowStatement: L("lanzar", "lanzar ${value}"),
    SwitchStatement: L("switch", "switch según ${test}"),
    SwitchBody: L("casos", "${body.length|elemento|elementos}"),
    CaseLabel: L("caso", "caso ${test}"),
    DefaultLabel: L("por defecto"),
    ArrowFunction: L(
      "función flecha",
      "función flecha con ${params.length|parámetro|parámetros}: ${body.describe}"
    ),
    FunctionExpression: L(
      "expresión de función",
      "expresión de función[?name: ${name}] con ${params.length|parámetro|parámetros}"
    ),
    ConditionalExpression: L(
      "condicional",
      "si ${test}, entonces ${then}, si no ${else}"
    ),
    NewExpression: L(
      "nuevo",
      "nuevo ${func} con ${args.length|argumento|argumentos}"
    ),
    YieldStar: L("producir todo", "producir todo de ${value}"),
    GeneratorDeclaration: L(
      "función generadora",
      "función generadora ${name} con ${params.length|parámetro|parámetros}"
    ),
    GeneratorExpression: L(
      "expresión generadora",
      "expresión generadora[?name: ${name}] con ${params.length|parámetro|parámetros}"
    ),
    GeneratorMethod: L(
      "método generador",
      "método generador ${name} con ${params.length|parámetro|parámetros}"
    ),
    AwaitExpression: L("await", "esperar ${value}"),
    SequenceExpression: L(
      "secuencia",
      "secuencia de ${items.length|expresión|expresiones}"
    ),
    ObjectPattern: L("patrón de objeto", "patrón de objeto: ${items.and}"),
    ArrayPattern: L("patrón de arreglo", "patrón de arreglo: ${items.and}"),
    PatternProperty: L(
      "propiedad del patrón",
      "${key}[?value:: ${value}][?default:, ${default} por defecto]"
    ),
    PatternName: L(
      "propiedad del patrón",
      "${key}[?default:, ${default} por defecto]"
    ),
    TryStatement: L(
      "try",
      "intentar: ${body.describe}[?handlers:, ${handlers.length|manejador|manejadores}]"
    ),
    CatchClause: L("catch", "atrapar[?param: ${param}]: ${body.describe}"),
    FinallyClause: L("finally", "al final: ${body.describe}"),
    RegExp: L("expresión regular"),
    LabeledStatement: L(
      "instrucción con etiqueta",
      "etiqueta ${label}: ${body.describe}"
    ),
    Label: L("etiqueta"),
    BreakStatement: L("break"),
    ContinueStatement: L("continue"),
    ClassExpression: L(
      "expresión de clase",
      "expresión de clase[?name: ${name}][?base:, que extiende ${base}]"
    ),
    PropertyDeclaration: L(
      "campo",
      "campo ${name}[?value:, con valor ${value}]"
    ),
    PrivatePropertyName: L("propiedad privada"),
    YieldExpression: L("yield", "producir[?value: ${value}]"),
    PostfixExpression: L("operación posfija", "${value}${op}"),
    ExportDeclaration: L("exportación", "exportar ${items.describe}"),
    ExportDefault: L(
      "exportación por defecto",
      "exportar por defecto ${items.describe}"
    ),
    ExportFrom: L(
      "reexportación",
      "reexportar ${items}[?alias: como ${alias}] desde ${source}"
    ),
    ImportDeclaration: L("importación", "importar desde ${source}"),
    ImportBare: L("importación", "importar ${source}"),
    ImportGroup: L("nombres importados"),
    ExportGroup: L("lista de exportación"),
    Star: L("estrella"),
    Block: L("bloque", "${body.length|instrucción|instrucciones}"),
    ExpressionStatement: L("instrucción", "${expr.describe}"),
    CallExpression: L(
      "llamada",
      "llamada a ${func} con ${args.length|argumento|argumentos}"
    ),
    MemberExpression: L("miembro", "${property} de ${object}"),
    Index: L("índice", "${object} en la posición ${index}"),
    TemplateString: L(
      "plantilla de texto",
      "plantilla de texto con ${parts.length|parte|partes}"
    ),
    ArrayExpression: L(
      "arreglo",
      "arreglo de ${elements.length|elemento|elementos}"
    ),
    ObjectExpression: L(
      "objeto",
      "objeto con ${properties.length|propiedad|propiedades}"
    ),
    Property: L("propiedad", "${key}: ${value}"),
    SpreadElement: L("valor propagado", "propagar ${value}"),
    super: L("super"),
    ImportMeta: L("información del módulo"),
    NewTarget: L("constructor"),
    BitOp: L("operador"),
    DefaultValue: L(
      "nombre con valor por defecto",
      "${name}, ${value} por defecto"
    ),
    StaticBlock: L("bloque estático", "bloque estático: ${body.describe}"),
    DebuggerStatement: L("depurador"),
    WithStatement: L("with", "con ${object}: ${body.describe}"),
    PrivatePropertyDefinition: L("propiedad privada"),
    Decorator: L("decorador", "decorador ${value}"),
    DynamicImport: L("llamada import", "importación de ${source}"),
    TaggedTemplateExpression: L(
      "plantilla etiquetada",
      "${template.describe}, con la etiqueta ${tag}"
    ),
    PropertyShorthand: L("propiedad", "${key}"),
    DecoratedClassDeclaration: L(
      "clase",
      "clase ${name}, con ${decorators.length|decorador|decoradores}"
    ),
    DecoratedClassExpression: L(
      "expresión de clase",
      "expresión de clase[?name: ${name}][?base:, que extiende ${base}], con ${decorators.length|decorador|decoradores}"
    ),
    DecoratedMethodDeclaration: L(
      "método",
      "método ${name} con ${params.length|parámetro|parámetros}, con ${decorators.length|decorador|decoradores}"
    ),
    DecoratedGeneratorMethod: L(
      "método generador",
      "método generador ${name} con ${params.length|parámetro|parámetros}, con ${decorators.length|decorador|decoradores}"
    ),
    DecoratedPropertyDeclaration: L(
      "campo",
      "campo ${name}[?value:, con valor ${value}], con ${decorators.length|decorador|decoradores}"
    ),
  },
  words: spanishTableWords,
};
