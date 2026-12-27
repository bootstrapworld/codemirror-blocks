/**
 * Java's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Java table, code `es`:
 * `withLocales(javaTable, { es: javaEs })`. Parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";

const MODS = "[?modifiers:${modifiers} ]";
const params = "${params.length|parámetro|parámetros}";
const args = "${args.length|argumento|argumentos}";
const statements = L("bloque", "${body.length|instrucción|instrucciones}");
const members = (label: string) => L(label, "${body.length|miembro|miembros}");
const declaration = (label: string, word = label) =>
  L(label, `${MODS}${word} \${type} \${vars.describe}`);
const method = (label: string) =>
  L(label, `${MODS}${label} \${name} con ${params}, que devuelve \${type}`);
const clause = (label: string, word: string) =>
  L(label, `${word} \${types.and}`);
const interfaces = "[?interfaces:, ${interfaces.describe}]";

export const javaEs: Locale = {
  name: "Español",
  nodes: {
    IntegerLiteral: L("número"),
    FloatingPointLiteral: L("número"),
    StringLiteral: L("cadena"),
    TextBlock: L("cadena"),
    CharacterLiteral: L("carácter"),
    BooleanLiteral: L("booleano"),
    null: L("null"),
    Identifier: L("nombre"),
    Definition: L("nombre"),
    this: L("this"),
    super: L("super"),
    ScopedIdentifier: L("nombre calificado"),
    Asterisk: L("todo"),
    Label: L("etiqueta"),
    ClassLiteral: L("literal de clase"),
    ...rows(
      [
        // (the type-family rows that stand in for a type)
        "TypeNumber",
        "TypeString",
        "TypeBool",
        "PrimitiveType",
        "TypeName",
        "ScopedTypeName",
        "GenericType",
        "ArrayType",
        "AnnotatedType",
        "void",
        "var",
      ],
      L("tipo")
    ),
    CatchType: L("tipo de excepción"),
    Wildcard: L("comodín"),
    TypeArguments: L("argumentos de tipo"),
    TypeParameters: L("parámetros de tipo"),
    TypePattern: L("patrón de tipo"),
    Modifiers: L("modificadores"),
    ...rows(
      ["ArithOp", "CompareOp", "LogicOp", "BitOp", "UpdateOp", "AssignOp"],
      L("operador")
    ),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),

    PackageDeclaration: L("paquete", "paquete ${name}"),
    ImportDeclaration: L("importación", "importar ${name}[?star:, todo]"),
    ClassDeclaration: L(
      "clase",
      `${MODS}clase \${name}[?superclass:, \${superclass.describe}]${interfaces}: \${body.describe}`
    ),
    InterfaceDeclaration: L(
      "interfaz",
      `${MODS}interfaz \${name}${interfaces}: \${body.describe}`
    ),
    EnumDeclaration: L(
      "enumeración",
      `${MODS}enumeración \${name}${interfaces}: \${body.describe}`
    ),
    Superclass: clause("superclase", "extiende"),
    SuperInterfaces: clause("interfaces", "implementa"),
    ExtendsInterfaces: clause("interfaces extendidas", "extiende"),
    Throws: clause("cláusula throws", "lanza"),
    ClassBody: members("cuerpo de la clase"),
    InterfaceBody: members("cuerpo de la interfaz"),
    EnumBody: L(
      "cuerpo de la enumeración",
      "${constants.length|constante|constantes}"
    ),
    EnumConstant: L(
      "constante de enumeración",
      "constante ${name}[?args:, con ${args.and}]"
    ),
    EnumBodyDeclarations: members("miembros de la enumeración"),
    FieldDeclaration: declaration("campo"),
    ConstantDeclaration: declaration("constante"),
    LocalVariableDeclaration: declaration("declaración", "declarar"),
    VariableDeclarator: L("variable", "${name}[?value:, con valor ${value}]"),
    MethodDeclaration: method("método"),
    MethodSignature: method("firma de método"),
    ConstructorDeclaration: L(
      "constructor",
      `${MODS}constructor \${name} con ${params}`
    ),
    ConstructorBody: statements,
    ExplicitConstructorInvocation: L(
      "llamada a constructor",
      `llamada al constructor \${keyword} con ${args}`
    ),
    FormalParameter: L("parámetro", `${MODS}parámetro \${type} \${name}`),
    SpreadParameter: L(
      "parámetro de longitud variable",
      `${MODS}cualquier cantidad de \${type} \${var.describe}`
    ),
    ReceiverParameter: L("parámetro receptor"),
    StaticInitializer: L(
      "inicializador estático",
      "inicializador estático: ${body.describe}"
    ),

    Block: statements,
    ExpressionStatement: L("instrucción", "${expr.describe}"),
    IfStatement: L("condicional", "si ${test}[?else:, con alternativa]"),
    WhileStatement: L("bucle while", "mientras ${test}"),
    DoStatement: L(
      "bucle do-while",
      "hacer ${body.describe}, mientras ${test}"
    ),
    ForStatement: L(
      "bucle for",
      "bucle for[?parts: sobre ${parts.header}]: ${body.describe}"
    ),
    EnhancedForStatement: L(
      "bucle for-each",
      "para cada ${type} ${name} en ${iterable}: ${body.describe}"
    ),
    ReturnStatement: L("retorno", "devolver[?value: ${value}]"),
    BreakStatement: L("salida", "salir[?label: de ${label}]"),
    ContinueStatement: L("continuar", "continuar[?label: ${label}]"),
    ThrowStatement: L("lanzamiento", "lanzar ${value}"),
    AssertStatement: L(
      "aserción",
      "asegurar ${test}[?message:, o si no ${message}]"
    ),
    LabeledStatement: L(
      "instrucción con etiqueta",
      "etiqueta ${label}: ${body.describe}"
    ),
    SynchronizedStatement: L(
      "bloque sincronizado",
      "sincronizado en ${lock}: ${body.describe}"
    ),
    SwitchStatement: L("selección", "según ${test}: ${body.describe}"),
    SwitchBlock: L("casos", "${body.length|elemento|elementos}"),
    CaseLabel: L("caso", "caso ${values.and}"),
    DefaultLabel: L("caso por defecto", "por defecto"),
    SwitchRule: L("regla de caso", "${label.describe}: ${body.describe}"),
    TryStatement: L(
      "try",
      "intentar: ${body.describe}[?handlers:, ${handlers.length|manejador|manejadores}]"
    ),
    TryWithResourcesStatement: L(
      "try con recursos",
      "intentar con ${resources.length|recurso|recursos}: ${body.describe}[?handlers:, ${handlers.length|manejador|manejadores}]"
    ),
    Resource: L("recurso", "recurso ${name}[?value:, con valor ${value}]"),
    CatchClause: L("catch", "capturar ${type} ${name}: ${body.describe}"),
    FinallyClause: L("finally", "al final: ${body.describe}"),

    BinaryExpression: L("operación", "${left} ${rest.spaced}"),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    UpdateExpression: L("actualización", "${op} ${value}"),
    PostfixUpdate: L("actualización", "${value} ${op}"),
    AssignmentExpression: L("asignación", "asignar ${value} a ${target}"),
    UpdateAssignment: L("asignación compuesta", "${target} ${op} ${value}"),
    TernaryExpression: L(
      "condicional",
      "si ${test}, entonces ${then}, si no ${else}"
    ),
    InstanceofExpression: L("prueba de tipo", "${value} instancia de ${type}"),
    CastExpression: L("conversión de tipo", "${value} convertido a ${type}"),
    ParenthesizedExpression: L(
      "paréntesis",
      "${parts.spaced} entre paréntesis"
    ),
    LambdaExpression: L("lambda", `lambda con ${params}: \${body.describe}`),
    MethodInvocation: L(
      "llamada a método",
      `llamada a \${method}[?object: en \${object}] con ${args}`
    ),
    MethodReference: L(
      "referencia a método",
      "referencia al método ${name} de ${object}"
    ),
    FieldAccess: L("acceso a campo", "${field} de ${object}"),
    ArrayAccess: L("elemento de arreglo", "${object} en la posición ${index}"),
    ObjectCreationExpression: L("objeto nuevo", `nuevo \${type} con ${args}`),
    ArrayCreationExpression: L(
      "arreglo nuevo",
      "arreglo nuevo de ${type}[?dims:, ${dims.describe}][?init:, ${init.describe}]"
    ),
    Dimension: L("dimensión de arreglo", "[?size:tamaño ${size}]"),
    ArrayInitializer: L(
      "arreglo",
      "arreglo de ${elements.length|elemento|elementos}"
    ),
    Permits: clause("tipos permitidos", "permite"),
    ConstructorName: L("constructor"),
    InnerCreationExpression: L(
      "objeto nuevo",
      `nuevo \${type} de \${outer} con ${args}`
    ),
  },
  words: spanishTableWords,
};
