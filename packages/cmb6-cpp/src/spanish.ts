/**
 * C++'s blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the C++ table, code `es`:
 * `withLocales(cppTable, { es: cppEs })`. Parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";

const params = "${params.length|parámetro|parámetros}";
/** a function or its declaration; `to`: what it returns is a reference or a pointer to */
const fn = (label: string, to = "") =>
  L(label, `${label} \${name} con ${params}[?ret:, que devuelve ${to}\${ret}]`);
const unary = (label: string) => L(label, `${label} \${value}`);
const member = (label: string, how: string) =>
  L(label, `\${field} ${how} \${object}`);

export const cppEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    RawString: L("cadena"),
    ConcatenatedString: L("cadena"),
    CharLiteral: L("carácter"),
    UserDefinedLiteral: L("literal"),
    True: L("booleano"),
    False: L("booleano"),
    nullptr: L("puntero nulo"),
    NULL: L("puntero nulo"),
    this: L("this"),
    Identifier: L("nombre"),
    FieldIdentifier: L("nombre de miembro"),
    NamespaceIdentifier: L("nombre de espacio de nombres"),
    ScopedIdentifier: L("nombre calificado"),
    ScopedFieldIdentifier: L("nombre calificado"),
    TemplateFunction: L("nombre de plantilla"),
    TemplateMethod: L("nombre de plantilla"),
    DestructorName: L("nombre de destructor"),
    OperatorName: L("nombre de operador"),
    OperatorCast: L("operador de conversión"),
    ...rows(
      [
        // (the type-family rows that stand in for a type)
        "TypeNumber",
        "TypeString",
        "TypeBool",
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
        "TypeStatement",
      ],
      L("tipo")
    ),
    ...rows(
      [
        "PointerDeclarator",
        "ReferenceDeclarator",
        "ArrayDeclarator",
        "StructuredBindingDeclarator",
        "ParenthesizedDeclarator",
        "VariadicDeclarator",
      ],
      L("nombre")
    ),
    ArithOp: L("operador"),
    CompareOp: L("operador"),
    LogicOp: L("operador"),
    BitOp: L("operador"),
    UpdateOp: L("operador"),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),

    PreprocDirective: L("directiva del preprocesador"),
    SystemLibString: L("cabecera"),
    PreprocArg: L("texto de reemplazo"),
    Include: L("inclusión", "incluir ${header}"),
    Define: L("definición", "definir ${name}[?value: como ${value}]"),
    UsingDeclaration: L("uso", "usar ${name}"),
    UsingNamespace: L(
      "uso de espacio de nombres",
      "usar el espacio de nombres ${name}"
    ),
    AliasDeclaration: L("alias de tipo", "el tipo ${name} equivale a ${type}"),
    TypeDefinition: L("typedef", "typedef ${type} como ${names}"),
    NamespaceDefinition: L(
      "espacio de nombres",
      "espacio de nombres[?name: ${name}]: ${body.describe}"
    ),

    Declaration: L(
      "variable",
      "variable ${name}, de tipo ${type}[?value:, con valor ${value}]"
    ),
    Declarations: L(
      "variables",
      "${items.length|variable|variables} de tipo ${type}"
    ),
    InitDeclarator: L("nombre con valor", "${name} con valor ${value}"),
    FieldDeclaration: L(
      "variable miembro",
      "variable miembro ${name}, de tipo ${type}[?value:, con valor ${value.describe}]"
    ),
    CtorArgs: L(
      "argumentos del constructor",
      "${args.length|argumento|argumentos}"
    ),
    InitializerList: L(
      "lista entre llaves",
      "lista de ${items.length|elemento|elementos}"
    ),

    FunctionDefinition: fn("función"),
    UnreadFunction: L("función ilegible"),
    ReferenceFunction: fn("función", "una referencia a "),
    PointerFunction: fn("función", "un puntero a "),
    Prototype: fn("declaración de función"),
    ReferencePrototype: fn("declaración de función", "una referencia a "),
    PointerPrototype: fn("declaración de función", "un puntero a "),
    Qualifier: L("const"),
    VirtualSpecifier: L("especificador"),
    Noexcept: L("noexcept"),
    DefaultMethodClause: L("por defecto"),
    DeleteMethodClause: L("eliminada"),
    ParameterDeclaration: L(
      "parámetro",
      "parámetro[?name: ${name}], de tipo ${type}"
    ),
    OptionalParameterDeclaration: L(
      "parámetro con valor por defecto",
      "parámetro ${name}, de tipo ${type}, por defecto ${value}"
    ),
    VariadicParameterDeclaration: L("parámetro variádico"),
    FieldInitializer: L(
      "inicializador de miembro",
      "inicializar ${name} con ${value.describe}"
    ),
    LambdaExpression: L("lambda", `lambda con ${params}: \${body.describe}`),
    LambdaCaptureSpecifier: L("capturas"),
    TrailingReturnType: L("tipo de retorno"),

    ClassSpecifier: L(
      "clase",
      "clase ${name}[?base:, ${base}] con ${body.describe}"
    ),
    StructSpecifier: L(
      "estructura",
      "estructura ${name}[?base:, ${base}] con ${body.describe}"
    ),
    BaseClassClause: L("clases base"),
    AccessSpecifier: L("etiqueta de acceso"),
    FieldDeclarationList: L("miembros", "${body.length|miembro|miembros}"),
    FriendDeclaration: L("amigo", "amigo ${item.describe}"),
    EnumSpecifier: L(
      "enumeración",
      "enumeración[?name: ${name}] con ${values.describe}"
    ),
    EnumClass: L(
      "enumeración",
      "enumeración[?name: ${name}] con ${values.describe}"
    ),
    UnionSpecifier: L("unión"),
    EnumeratorList: L(
      "valores de enumeración",
      "${items.length|valor|valores}"
    ),
    Enumerator: L(
      "valor de enumeración",
      "${name}[?value: con valor ${value}]"
    ),
    TemplateDeclaration: L(
      "plantilla",
      "plantilla ${params}: ${item.describe}"
    ),
    TemplateParameterList: L("parámetros de plantilla"),

    CompoundStatement: L("bloque", "${body.length|instrucción|instrucciones}"),
    ExpressionStatement: L("instrucción", "${expr.describe}"),
    EmptyStatement: L("instrucción vacía"),
    IfStatement: L("si", "si ${test}[?else:, con alternativa]"),
    IfInit: L("si", "si ${test}[?else:, con alternativa]"),
    WhileStatement: L("mientras", "mientras ${test}"),
    DoStatement: L(
      "hacer mientras",
      "hacer ${body.describe}, mientras ${test}"
    ),
    ForStatement: L(
      "bucle for",
      "bucle for[?parts: sobre ${parts.header}]: ${body.describe}"
    ),
    ForRangeLoop: L(
      "bucle for por elementos",
      "para cada ${var} en ${iterable}: ${body.describe}"
    ),
    ForRangeInit: L(
      "bucle for por elementos",
      "para cada ${var} en ${iterable}: ${body.describe}"
    ),
    SwitchStatement: L("switch", "según ${value}: ${body.describe}"),
    SwitchInit: L("switch", "según ${value}: ${body.describe}"),
    CaseStatement: L(
      "caso",
      "caso ${value}: ${body.length|instrucción|instrucciones}"
    ),
    DefaultCase: L(
      "caso por defecto",
      "caso por defecto: ${body.length|instrucción|instrucciones}"
    ),
    ReturnStatement: L("retorno", "retornar[?value: ${value}]"),
    BreakStatement: L("salir"),
    ContinueStatement: L("continuar"),
    ThrowStatement: L("lanzar", "lanzar[?value: ${value}]"),
    TryStatement: L(
      "intentar",
      "intentar, con ${catches.length|captura|capturas}"
    ),
    CatchClause: L(
      "capturar",
      "capturar[?params: ${params}][?words: cualquier cosa]: ${body.describe}"
    ),

    StreamOutput: L(
      "salida",
      "escribir en ${stream}: ${items.length|valor|valores}"
    ),
    StreamInput: L(
      "entrada",
      "leer de ${stream}: ${items.length|valor|valores}"
    ),
    BinaryExpression: L("operación", "${left} ${rest.spaced}"),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    Dereference: unary("valor apuntado por"),
    AddressOf: unary("dirección de"),
    UpdateExpression: L("incremento o decremento", "${value} ${op}"),
    PrefixUpdate: L("incremento o decremento", "${op} ${value}"),
    AssignmentExpression: L("asignación", "asignar ${value} a ${target}"),
    CompoundAssignment: L("actualización", "${target} ${op} ${value}"),
    PointerAssignment: L(
      "asignación por puntero",
      "asignar ${value} al valor apuntado por ${target}"
    ),
    PointerCompoundAssignment: L(
      "actualización por puntero",
      "el valor apuntado por ${target} ${op} ${value}"
    ),
    ConditionalExpression: L(
      "condicional",
      "${then} si ${test}, si no ${else}"
    ),
    CommaExpression: L(
      "secuencia",
      "${items.length|expresión|expresiones} en orden"
    ),
    ParenthesizedExpression: L(
      "paréntesis",
      "${parts.spaced} entre paréntesis"
    ),
    CallExpression: L(
      "llamada",
      "llamada a ${func} con ${args.length|argumento|argumentos}"
    ),
    FieldExpression: member("miembro", "de"),
    ArrowExpression: member("flecha", "a través de"),
    SubscriptExpression: L("índice", "${object} en ${index}"),
    CastExpression: L("conversión de tipo", "${value} como ${type}"),
    SizeofExpression: unary("tamaño de"),
    CompoundLiteralExpression: L(
      "valor entre llaves",
      "${type} de ${value.describe}"
    ),
    NewExpression: L("nuevo", "nuevo ${type}"),
    NewDeclarator: L("tamaño del arreglo"),
    DeleteExpression: unary("borrar"),
    DeleteArray: unary("borrar el arreglo"),
    NamespaceAlias: L(
      "alias de espacio de nombres",
      "el espacio de nombres ${name} representa ${target}"
    ),
    BitField: L(
      "variable miembro",
      "variable miembro[?name: ${name.and},] de tipo ${type}, de ${size} bits"
    ),
    RequiresClause: L("restricción"),
    AbstractDeclarator: L("declarador"),
    ParamPack: L("paquete de parámetros"),
    Attribute: L("atributo"),
    ConstrainedTemplate: L(
      "plantilla",
      "plantilla ${params} ${constraint}: ${item.describe}"
    ),
    NewAt: L("nuevo", "nuevo ${type} en ${place}"),
    Placement: L("lugar"),
  },
  words: spanishTableWords,
};
