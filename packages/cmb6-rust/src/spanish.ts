/**
 * Rust's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Rust table, code `es`:
 * `withLocales(rustTable, { es: rustEs })`. Parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";

const params = "${params.length|parámetro|parámetros}";
const fn = (label: string) =>
  L(label, `${label} \${name} con ${params}[?ret:, que devuelve \${ret}]`);
const letRow = (label: string, other = "") =>
  L(
    label,
    `${label} \${pattern}[?type:, de tipo \${type}][?value:, con valor \${value}]${other}`
  );
const constant = (label: string) =>
  L(label, `${label} \${name}, de tipo \${type}[?value:, con valor \${value}]`);
const keyworded = (label: string) => L(label, `${label}: \${body.describe}`);
const items = (label: string, slot: string, one: string, many: string) =>
  L(label, `\${${slot}.length|${one}|${many}}`);
export const rustEs: Locale = {
  name: "Español",
  nodes: {
    Integer: L("número"),
    Float: L("número"),
    String: L("cadena"),
    RawString: L("cadena"),
    Char: L("carácter"),
    Boolean: L("booleano"),
    Identifier: L("nombre"),
    BoundIdentifier: L("nombre"),
    FieldIdentifier: L("nombre de campo"),
    ScopedIdentifier: L("ruta"),
    self: L("self"),
    UnitExpression: L("unidad"),
    Lifetime: L("tiempo de vida"),
    LoopLabel: L("etiqueta de bucle"),
    ...rows(
      [
        "TypeIdentifier",
        "ScopedTypeIdentifier",
        "GenericType",
        "FunctionType",
        "ReferenceType",
        "PointerType",
        "TupleType",
        "UnitType",
        "ArrayType",
        "EmptyType",
        "DynamicType",
        "AbstractType",
        "BoundedType",
        "SelfType",
        "MetaType",
        // (the type-family rows that stand in for them)
        "TypeInt",
        "TypeFloat",
        "TypeString",
        "TypeBool",
        "TypeCollection",
        "TypeRef",
        "TypeRefMut",
        "TypeUser",
        "TypeResult",
        "TypeOption",
      ],
      L("tipo")
    ),
    ...rows(
      [
        "_",
        "TuplePattern",
        "StructPattern",
        "SlicePattern",
        "CapturedPattern",
        "ReferencePattern",
        "RefPattern",
        "MutPattern",
        "RangePattern",
        "OrPattern",
        "MacroPattern",
        "LiteralPattern",
        "SelfPattern",
        "MetaPattern",
      ],
      L("patrón")
    ),
    TypeArgList: L("argumentos de tipo"),
    TypeParamList: L("parámetros de tipo"),
    TraitBounds: L("límites de rasgo"),
    WhereClause: L("cláusula where"),
    OrderedFieldDeclarationList: L("campos de tupla"),
    UseList: L("nombres"),
    ScopedUseList: L("nombres"),
    UseWildcard: L("todo"),
    UseAsClause: L("nombre cambiado"),
    Attribute: L("atributo"),
    InnerAttribute: L("atributo"),
    ArithOp: L("operador"),
    CompareOp: L("operador"),
    LogicOp: L("operador"),
    BitOp: L("operador"),
    DerefOp: L("operador"),
    UpdateOp: L("operador"),
    "..": L("rango"),
    "..=": L("rango inclusivo"),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),
    Vis: L("visibilidad"),
    ExternModifier: L("externo"),

    Block: L("bloque", "${body.length|instrucción|instrucciones}"),
    ExpressionStatement: L("instrucción", "${expr.describe}"),
    LetDeclaration: letRow("let"),
    LetCondition: L("let", "let ${pattern}[?value:, con valor ${value}]"),
    LetMut: letRow("let mutable"),
    LetElse: letRow("let con alternativa", ", si no ${else.describe}"),
    ConstItem: constant("constante"),
    StaticItem: constant("estática"),
    StaticMut: constant("estática mutable"),
    BinaryExpression: L("operación", "${left} ${rest.spaced}"),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    ReferenceExpression: L("referencia", "referencia a ${value}"),
    MutReference: L("referencia mutable", "referencia mutable a ${value}"),
    TryExpression: L("propagar error", "probar ${value}"),
    AwaitExpression: L("espera", "esperar ${value}"),
    AssignmentExpression: L("asignación", "asignar ${value} a ${target}"),
    UpdateAssignment: L("actualización", "${target} ${op} ${value}"),
    TypeCastExpression: L("conversión de tipo", "${value} como ${type}"),
    ReturnExpression: L("retorno", "devolver[?value: ${value}]"),
    BreakExpression: L(
      "salir del bucle",
      "salir[?label: de ${label}][?value: con ${value}]"
    ),
    ContinueExpression: L("continuar", "continuar[?label: ${label}]"),
    ParenthesizedExpression: L(
      "paréntesis",
      "${parts.spaced} entre paréntesis"
    ),
    TupleExpression: L("tupla", "tupla de ${items.length|elemento|elementos}"),
    ArrayExpression: L(
      "arreglo",
      "arreglo de ${elements.length|elemento|elementos}"
    ),
    ArrayRepeat: L("arreglo repetido", "arreglo de ${value}, ${count} veces"),
    RangeExpression: L("rango", "rango ${parts.spaced}"),
    InclusiveRange: L("rango inclusivo", "rango inclusivo ${parts.spaced}"),
    CallExpression: L(
      "llamada",
      "llamada a ${func} con ${args.length|argumento|argumentos}"
    ),
    GenericFunction: L("función genérica", "${func} de ${types}"),
    MacroInvocation: L("llamada a macro", "macro ${name} con ${args.describe}"),
    ...Object.fromEntries(
      ["ParenthesizedTokens", "BracketedTokens", "BracedTokens"].map((n) => [
        n,
        L("argumentos de macro", "${args.length|argumento|argumentos}"),
      ])
    ),
    MacroArgument: L("argumento de macro"),
    FieldExpression: L("campo", "${field} de ${object}"),
    IndexExpression: L("índice", "${object} en la posición ${index}"),
    StructExpression: L(
      "valor de estructura",
      "${name} con ${fields.describe}"
    ),
    FieldInitializerList: items(
      "valores de campos",
      "items",
      "campo",
      "campos"
    ),
    FieldInitializer: L("valor de campo", "${name} con valor ${value}"),
    ShorthandFieldInitializer: L("valor de campo"),
    BaseFieldInitializer: L("campos restantes"),
    ClosureExpression: L(
      "clausura",
      `clausura con ${params}: \${body.describe}`
    ),
    Parameter: L("parámetro", "parámetro ${name}[?type:, de tipo ${type}]"),
    SelfParameter: L("parámetro self"),
    SelfRef: L("parámetro self"),
    SelfRefMut: L("parámetro self"),
    VariadicParameter: L("parámetro variádico"),

    IfExpression: L("condicional", "si ${test}[?else:, con alternativa]"),
    LetChain: L("cadena de condiciones"),
    MatchExpression: L("coincidencia", "comparar ${value}: ${arms.describe}"),
    MatchBlock: items("casos", "arms", "caso", "casos"),
    MatchArm: L(
      "caso",
      "cuando ${pattern}[?guard:, ${guard.describe}], ${value.describe}"
    ),
    Guard: L("guarda", "si ${test}"),
    WhileExpression: L("bucle while", "mientras ${test}"),
    LoopExpression: keyworded("bucle"),
    ForExpression: L(
      "bucle for",
      "para cada ${var} en ${iterable}: ${body.describe}"
    ),
    UnsafeBlock: keyworded("bloque inseguro"),
    AsyncBlock: keyworded("bloque asíncrono"),
    ConstBlock: keyworded("bloque constante"),
    TryBlock: keyworded("bloque try"),
    LabeledBlock: L("bloque con etiqueta", "bloque ${label}: ${body.describe}"),

    FunctionItem: fn("función"),
    FunctionSignature: fn("firma de función"),
    StructItem: L("estructura", "estructura ${name} con ${fields.describe}"),
    UnitStruct: L("estructura", "estructura ${name}[?tuple: con ${tuple}]"),
    UnionItem: L("unión", "unión ${name} con ${fields.describe}"),
    FieldDeclarationList: items("campos", "fields", "campo", "campos"),
    FieldDeclaration: L("campo", "campo ${name}, de tipo ${type}"),
    EnumItem: L("enumeración", "enumeración ${name} con ${variants.describe}"),
    EnumVariantList: items("variantes", "variants", "variante", "variantes"),
    EnumVariant: L(
      "variante",
      "variante ${name}[?data: de ${data}][?value:, con valor ${value}]"
    ),
    ImplItem: L(
      "implementación",
      "implementación de ${type}: ${body.describe}"
    ),
    TraitImpl: L(
      "implementación de rasgo",
      "implementación de [?words:no ]${trait} para ${type}: ${body.describe}"
    ),
    TraitItem: L("rasgo", "rasgo ${name}: ${body.describe}"),
    DeclarationList: L(
      "declaraciones",
      "${body.length|declaración|declaraciones}"
    ),
    ModItem: L("módulo", "módulo ${name}: ${body.describe}"),
    ModDeclaration: L("declaración de módulo", "módulo ${name}"),
    ForeignModItem: L("bloque externo", "bloque externo: ${body.describe}"),
    TypeItem: L("alias de tipo", "tipo ${name}[?type: igual a ${type}]"),
    AssociatedType: L("tipo asociado", "tipo asociado ${name}"),
    UseDeclaration: L("importación", "usar ${path}"),
    ExternCrateDeclaration: L(
      "paquete externo",
      "paquete externo ${name}[?alias: como ${alias}]"
    ),
    AttributeItem: L(
      "elemento con atributos",
      "${item.describe}, con ${attributes.length|atributo|atributos}"
    ),
  },
  words: spanishTableWords,
};
