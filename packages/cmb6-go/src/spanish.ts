/**
 * Go's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Go table, code `es`:
 * `withLocales(goTable, { es: goEs })`. Parse errors stay in English.
 */
import { spanishTableWords, type Locale } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });
const rows = (names: string[], label: string) =>
  Object.fromEntries(names.map((n) => [n, L(label)]));

const params = "${params.length|parámetro|parámetros}";
const spec = (label: string) =>
  L(
    label,
    `${label} \${names}[?type:, de tipo \${type}][?value:, con valor \${value}]`
  );
const group = (label: string) =>
  L(label, `${label}: \${specs.length|declaración|declaraciones}`);
const jump = (label: string) => L(label, `${label}[?label: \${label}]`);
const items = (label: string, slot: string, one: string, many: string) =>
  L(label, `\${${slot}.length|${one}|${many}}`);
const call = (label: string, end = "") =>
  L(label, `llamada a \${func} con \${args.length|argumento|argumentos}${end}`);
const slice = (describe: string) => L("rebanada", describe);

export const goEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    Rune: L("carácter"),
    Bool: L("booleano"),
    Nil: L("nil"),
    VariableName: L("nombre"),
    DefName: L("nombre"),
    FieldName: L("nombre de campo"),
    LabelName: L("nombre de etiqueta"),
    ...rows(
      [
        "TypeName",
        "QualifiedType",
        "ParameterizedType",
        "PointerType",
        "SliceType",
        "ArrayType",
        "MapType",
        "ChannelType",
        "FunctionType",
        "ParenthesizedType",
        "UnderlyingType",
        // (the type-family rows that stand in for `TypeName`)
        "TypeInt",
        "TypeFloat",
        "TypeString",
        "TypeBool",
        "TypeError",
        "TypeUser",
      ],
      "tipo"
    ),
    TypeParams: L("parámetros de tipo"),
    TypeArgs: L("argumentos de tipo"),
    ...rows(
      [
        "ArithOp",
        "CompareOp",
        "LogicOp",
        "BitOp",
        "DerefOp",
        "UpdateOp",
        "IncDecOp",
      ],
      "operador"
    ),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),

    PackageClause: L("paquete", "paquete ${name}"),
    ImportDecl: L("importación", "importar ${spec.describe}"),
    ImportGroup: group("importaciones"),
    ImportSpec: L("paquete importado", "${path}[?alias: como ${alias}]"),
    DotImport: L("importación con punto"),

    Block: items("bloque", "body", "instrucción", "instrucciones"),
    VarDecl: spec("variable"),
    VarSpec: spec("variable"),
    VarGroup: group("variables"),
    ConstDecl: spec("constante"),
    ConstSpec: spec("constante"),
    ConstGroup: group("constantes"),
    ShortVarDecl: L(
      "declaración corta de variable",
      "nuevo ${names}, con valor ${value}"
    ),
    TypeDecl: L("tipo", "tipo ${name}: ${type.describe}"),
    TypeSpec: L("tipo", "tipo ${name}: ${type.describe}"),
    TypeAlias: L("alias de tipo", "alias de tipo ${name}, de ${type}"),
    TypeGroup: group("tipos"),

    StructType: L("estructura", "estructura con ${body.describe}"),
    StructBody: items("campos", "fields", "campo", "campos"),
    FieldDecl: L(
      "campo",
      "campo[?names: ${names},] de tipo ${type}[?tag:, con etiqueta ${tag}]"
    ),
    EmbeddedPointer: L(
      "puntero incrustado",
      "puntero incrustado a ${type}[?tag:, con etiqueta ${tag}]"
    ),
    InterfaceType: L("interfaz", "interfaz con ${body.describe}"),
    InterfaceBody: items("miembros", "members", "miembro", "miembros"),
    MethodElem: L(
      "firma de método",
      `método \${name} con ${params}[?ret:, que devuelve \${ret}]`
    ),
    TypeElem: L("conjunto de tipos", "uno de ${types}"),

    FunctionDecl: L(
      "función",
      `función \${name} con ${params}[?ret:, que devuelve \${ret}]`
    ),
    MethodDecl: L(
      "método",
      `método \${name} sobre \${receiver} con ${params}[?ret:, que devuelve \${ret}]`
    ),
    FunctionLiteral: L(
      "función literal",
      `función literal con ${params}[?ret:, que devuelve \${ret}]`
    ),
    Receiver: L("receptor", "receptor ${params}"),
    Results: items("resultados", "params", "resultado", "resultados"),
    Parameter: L("parámetro", "parámetro[?names: ${names},] de tipo ${type}"),
    VariadicParameter: L(
      "parámetro variádico",
      "parámetro variádico[?names: ${names},] de tipo ${type}"
    ),

    Assignment: L("asignación", "asignar ${value} a ${targets}"),
    UpdateAssignment: L("actualización", "${target} ${op} ${value}"),
    IncDecStatement: L("incremento o decremento", "${target} ${op}"),
    SendStatement: L("envío", "enviar ${value} a ${channel}"),
    ReceiveDeclare: L(
      "recibir en variables nuevas",
      "nuevo ${names}, recibido de ${value}"
    ),
    ReceiveAssign: L(
      "recibir en variables",
      "asignar a ${targets} lo recibido de ${value}"
    ),

    BinaryExp: L("operación", "${left} ${rest.spaced}"),
    UnaryExp: L("operación unaria", "${op} ${value}"),
    Receive: L("recepción", "recibir de ${value}"),
    ParenthesizedExpr: L("paréntesis", "${parts.spaced} entre paréntesis"),
    SelectorExpr: L("selector", "${field} de ${object}"),
    IndexExpr: L("índice", "${object} en ${index}"),
    SliceExpr: slice("todo ${object}, como rebanada"),
    SliceFrom: slice("rebanada de ${object} desde ${low}"),
    SliceTo: slice("rebanada de ${object} hasta ${high}"),
    SliceBoth: slice("rebanada de ${object} desde ${low} hasta ${high}"),
    SliceFull: slice(
      "rebanada de ${object} desde ${low} hasta ${high}, con capacidad ${max}"
    ),
    TypeAssertion: L("aserción de tipo", "${value} afirmado como ${type}"),
    Conversion: L("conversión", "${value} convertido a ${type}"),
    CallExpr: call("llamada"),
    SpreadCall: call(
      "llamada que expande el último argumento",
      ", el último expandido"
    ),
    ParameterizedExpr: L("función genérica", "${func} de ${types}"),
    TypedLiteral: L("literal compuesto", "${type} con ${value.describe}"),
    LiteralValue: items("elementos", "elements", "elemento", "elementos"),
    KeyedElement: L("elemento con clave", "${key} con valor ${value}"),

    IfStatement: L(
      "si",
      "si[?init: ${init.describe}, entonces] ${test}[?else:, con un si no]"
    ),
    ErrorCheck: L(
      "revisión de error",
      "si[?init: ${init.describe}, entonces] ${test}[?else:, con un si no]"
    ),
    ForStatement: L(
      "bucle for",
      "bucle[?header: para ${header.describe}]: ${body.describe}"
    ),
    ForClause: L("cláusulas del bucle", "${clauses.spaced}"),
    RangeDeclare: L(
      "recorrido con variables nuevas",
      "${names} recorriendo ${value}"
    ),
    RangeAssign: L("recorrido", "${targets} recorriendo ${value}"),
    SwitchStatement: L(
      "selección por casos",
      "según[?value: ${value}][?init:, tras ${init.describe}]: ${body.describe}"
    ),
    TypeSwitchStatement: L(
      "selección por tipo",
      "según el tipo de ${value}[?name:, como ${name}]: ${body.describe}"
    ),
    SelectStatement: L("select", "select: ${body.describe}"),
    SwitchBlock: items("casos", "body", "elemento", "elementos"),
    SelectBlock: items("casos", "body", "elemento", "elementos"),
    Case: L("caso", "caso ${values.describe}"),
    DefaultCase: L("caso por defecto"),

    ReturnStatement: L("retorno", "devolver[?value: ${value}]"),
    Break: jump("salir"),
    Continue: jump("continuar"),
    Goto: jump("ir a"),
    FallthroughStatement: L("pasar al caso siguiente"),
    GoStatement: L("go", "iniciar una gorrutina: ${value.describe}"),
    DeferStatement: L("defer", "aplazar ${value.describe}"),
    LabeledStatement: L(
      "instrucción etiquetada",
      "etiqueta ${label}[?statement:, ${statement.describe}]"
    ),
  },
  words: spanishTableWords,
};
