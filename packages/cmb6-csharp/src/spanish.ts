/**
 * C#'s blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the C# table, code `es`:
 * `withLocales(csharpTable, { es: csharpEs })`. Parse errors stay in English.
 */
import { spanishTableWords, type Locale } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });
const rows = (names: string[], label: string) =>
  Object.fromEntries(names.map((n) => [n, L(label)]));

const MODS = "[?modifiers:${modifiers} ]";
const params = "${params.length|parámetro|parámetros}";
const args = "${args.length|argumento|argumentos}";
const statements = L("bloque", "${body.length|instrucción|instrucciones}");
const declaration = (label: string, word = label) =>
  L(label, `${MODS}${word} \${type} \${vars.describe}`);
const method = (label: string) =>
  L(label, `${MODS}${label} \${name} con ${params}, que devuelve \${type}`);
const typeDefinition = (word: string) =>
  L(
    word,
    `${MODS}${word} \${name}[?bases:, \${bases.describe}]: \${body.describe}`
  );

export const csharpEs: Locale = {
  name: "Español",
  nodes: {
    IntegerLiteral: L("número"),
    FloatingPointLiteral: L("número"),
    StringLiteral: L("cadena"),
    InterpolatedString: L("cadena interpolada"),
    CharacterLiteral: L("carácter"),
    BooleanLiteral: L("booleano"),
    null: L("null"),
    Identifier: L("nombre"),
    Definition: L("nombre"),
    this: L("this"),
    base: L("base"),
    ScopedIdentifier: L("nombre calificado"),
    Label: L("etiqueta"),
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
        "NullableType",
        "var",
      ],
      "tipo"
    ),
    CatchType: L("tipo de excepción"),
    TypeArguments: L("argumentos de tipo"),
    TypeParameters: L("parámetros de tipo"),
    WhereClause: L("restricción de tipo"),
    Modifiers: L("modificadores"),
    ParameterModifier: L("modificador de parámetro"),
    AccessorKeyword: L("accesor"),
    NotPattern: L("no"),
    ...rows(
      ["ArithOp", "CompareOp", "LogicOp", "BitOp", "UpdateOp", "AssignOp"],
      "operador"
    ),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),
    Directive: L("directiva"),

    UsingDirective: L("using", "usar [?alias:${alias} como ]${name}"),
    NamespaceDeclaration: L(
      "espacio de nombres",
      "espacio de nombres ${name}[?body:: ${body.describe}]"
    ),
    NamespaceBody: L(
      "cuerpo del espacio de nombres",
      "${body.length|declaración|declaraciones}"
    ),
    ClassDeclaration: typeDefinition("clase"),
    StructDeclaration: typeDefinition("estructura"),
    InterfaceDeclaration: typeDefinition("interfaz"),
    EnumDeclaration: typeDefinition("enumeración"),
    DelegateDeclaration: method("delegado"),
    BaseList: L("tipos base", "basado en ${types.and}"),
    ClassBody: L("cuerpo de la clase", "${body.length|miembro|miembros}"),
    EnumBody: L(
      "cuerpo de la enumeración",
      "${constants.length|constante|constantes}"
    ),
    EnumConstant: L(
      "constante de enumeración",
      "constante ${name}[?value:, igual a ${value}]"
    ),
    AttributeList: L("atributo"),
    FieldDeclaration: declaration("campo"),
    LocalVariableDeclaration: declaration("declaración", "declarar"),
    VariableDeclarator: L("variable", "${name}[?value:, con valor ${value}]"),
    PropertyDeclaration: L(
      "propiedad",
      `${MODS}propiedad \${type} \${name}[?accessors:, con \${accessors.describe}][?body:, \${body.describe}][?value:, con valor \${value}]`
    ),
    AccessorList: L("accesores", "${body.length|accesor|accesores}"),
    Accessor: L("accesor", `${MODS}\${keyword}[?body:: \${body.describe}]`),
    ArrowBody: L("cuerpo de expresión", "da ${value}"),
    MethodDeclaration: method("método"),
    MethodSignature: method("firma de método"),
    ConstructorDeclaration: L(
      "constructor",
      `${MODS}constructor \${name} con ${params}`
    ),
    BaseInitializer: L(
      "llamada al constructor base",
      `llamada al constructor base con ${args}`
    ),
    ThisInitializer: L(
      "llamada a constructor",
      `llamada a este constructor con ${args}`
    ),
    FormalParameter: L(
      "parámetro",
      `${MODS}parámetro [?mode:\${mode} ]\${type} \${name}[?value:, por defecto \${value}]`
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
    ForEachStatement: L(
      "bucle foreach",
      "para cada ${type} ${name} en ${iterable}: ${body.describe}"
    ),
    ReturnStatement: L("retorno", "devolver[?value: ${value}]"),
    BreakStatement: L("salida", "salir"),
    ContinueStatement: L("continuar", "continuar"),
    YieldReturn: L("yield return", "entregar ${value}"),
    YieldBreak: L("yield break", "terminar la secuencia"),
    ThrowStatement: L("lanzamiento", "lanzar[?value: ${value}]"),
    LockStatement: L("bloqueo", "bloquear ${lock}: ${body.describe}"),
    UsingStatement: L(
      "instrucción using",
      "usando ${resource}: ${body.describe}"
    ),
    Resource: L("recurso", "recurso ${type} ${var.describe}"),
    LabeledStatement: L(
      "instrucción con etiqueta",
      "etiqueta ${label}: ${body.describe}"
    ),
    SwitchStatement: L("selección", "según ${test}: ${body.describe}"),
    SwitchBlock: L("casos", "${body.length|elemento|elementos}"),
    CaseLabel: L("caso", "caso ${values.and}[?guard:, cuando ${guard}]"),
    DefaultLabel: L("caso por defecto", "por defecto"),
    TypePattern: L("patrón de tipo", "${type} llamado ${name}"),
    SwitchExpression: L("expresión switch", "según ${test}: ${arms.describe}"),
    SwitchExpressionBody: L("opciones", "${body.length|opción|opciones}"),
    SwitchArm: L("opción", "${pattern.spaced}: ${value}"),
    TryStatement: L(
      "try",
      "intentar: ${body.describe}[?handlers:, ${handlers.length|manejador|manejadores}]"
    ),
    CatchClause: L(
      "catch",
      "capturar[?type: ${type}][?name: ${name}]: ${body.describe}"
    ),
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
    IsExpression: L(
      "prueba de tipo",
      "${value} es [?not:no ]${type}[?name: llamado ${name}]"
    ),
    AsExpression: L("conversión as", "${value} como ${type}"),
    CastExpression: L("conversión de tipo", "${value} convertido a ${type}"),
    AwaitExpression: L("await", "esperar ${value}"),
    ThrowExpression: L("lanzamiento", "lanzar ${value}"),
    TypeofExpression: L("typeof", "tipo de ${type}"),
    DefaultExpression: L(
      "valor por defecto",
      "valor por defecto[?type: de ${type}]"
    ),
    ParenthesizedExpression: L(
      "paréntesis",
      "${parts.spaced} entre paréntesis"
    ),
    LambdaExpression: L("lambda", `lambda con ${params}: \${body.describe}`),
    MethodInvocation: L(
      "llamada a método",
      `llamada a \${method}[?object: en \${object}] con ${args}`
    ),
    RefArgument: L(
      "argumento por referencia",
      "${keyword}[?type: ${type}] ${value}"
    ),
    NamedArgument: L("argumento con nombre", "${name}: ${value}"),
    FieldAccess: L("acceso a campo", "${field} de ${object}"),
    NullAccess: L("acceso seguro a campo", "${field} de ${object}, si existe"),
    ArrayAccess: L(
      "elemento de arreglo",
      "${object} en la posición ${index.and}"
    ),
    ObjectCreationExpression: L(
      "objeto nuevo",
      `objeto nuevo[?type: \${type}] con ${args}[?init:, preparado con \${init.describe}]`
    ),
    ArrayCreationExpression: L(
      "arreglo nuevo",
      "arreglo nuevo[?type: de ${type}][?dims:, ${dims.describe}][?init:, ${init.describe}]"
    ),
    Dimension: L("dimensión de arreglo", "[?size:tamaño ${size.and}]"),
    ArrayInitializer: L(
      "lista",
      "lista de ${elements.length|elemento|elementos}"
    ),
  },
  words: spanishTableWords,
};
