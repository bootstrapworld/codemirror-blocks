/**
 * Pyret's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Pyret table, code `es`:
 * `withLocales(pyretTable, { es: pyretEs })`. Parse errors are translated by `translateError`.
 */
import { spanishTableWords, type Locale } from "@bootstrapworld/cm6-blocks";
import { explainPyret } from "./tree";

/** how the reader names a token in a sentence ("a name", "the end of the program", or the token in quotes) */
const tok = (t: string): string =>
  t === "a name"
    ? "un nombre"
    : t === "the end of the program"
      ? "el fin del programa"
      : t;

/** the Spanish of one of the Pyret reader's sentences (the sentence itself when it has no translation) */
export function translateError(m: string): string {
  let r: RegExpMatchArray | null;
  const exact: Record<string, string> = {
    "this comment is not closed with |#":
      "este comentario no está cerrado con |#",
    "this string is not closed": "esta cadena no está cerrada",
    "the left of = must be a name": "la izquierda de = debe ser un nombre",
    "only a name can be assigned to": "solo se le puede asignar a un nombre",
    "a function's parameters must follow its name with no space":
      "los parámetros de una función deben seguir a su nombre sin espacio",
    "the program ends where an expression was expected":
      "el programa termina donde se esperaba una expresión",
    "expected ( after %": "se esperaba ( después de %",
    "expected ( after the function of the for":
      "se esperaba ( después de la función del for",
    "expected ( and the type after cases":
      "se esperaba ( y el tipo después de cases",
    "expected > to close the type arguments":
      "se esperaba > para cerrar los argumentos de tipo",
    "expected > to close the type parameters":
      "se esperaba > para cerrar los parámetros de tipo",
    "expected ascending or descending": "se esperaba ascending o descending",
    "expected ( after hiding": "se esperaba ( después de hiding",
  };
  if (exact[m]) return exact[m];
  if ((r = m.match(/^expected a : here, found (.+)$/)))
    return `se esperaba un : aquí, pero se encontró ${tok(r[1])}`;
  if ((r = m.match(/^expected \( for the parameters, found (.+)$/)))
    return `se esperaba ( para los parámetros, pero se encontró ${tok(r[1])}`;
  if ((r = m.match(/^expected an annotation, found (.+)$/)))
    return `se esperaba una anotación, pero se encontró ${tok(r[1])}`;
  if ((r = m.match(/^expected (.+), found the end of the program$/)))
    return `se esperaba ${tok(r[1])}, pero el programa termina`;
  if ((r = m.match(/^expected (.+), found (.+)$/)))
    return `se esperaba ${tok(r[1])}, pero se encontró ${tok(r[2])}`;
  if ((r = m.match(/^Pyret did not expect (.+) here$/)))
    return `Pyret no esperaba ${r[1]} aquí`;
  if ((r = m.match(/^Pyret does not know the character (.+)$/)))
    return `Pyret no conoce el carácter ${r[1]}`;
  if ((r = m.match(/^the operator (.+) needs a space on each side$/)))
    return `el operador ${r[1]} necesita un espacio a cada lado`;
  if ((r = m.match(/^unexpected (.+)$/))) return `${r[1]} inesperado`;
  return m;
}

const L = (label: string, describe?: string) => ({ label, describe });

export const pyretEs: Locale = {
  name: "Español",
  explain: (text: string, from?: number, to?: number) => {
    const m = explainPyret(text, from, to);
    return m === undefined ? m : translateError(m);
  },
  nodes: {
    Name: L("nombre"),
    Prop: L("propiedad"),
    Module: L("módulo"),
    Number: L("número"),
    String: L("cadena"),
    Boolean: L("booleano"),
    Blank: L("espacio en blanco"),
    Op: L("operador"),
    CheckOp: L("operador de prueba"),
    Shadow: L("sombra"),
    Ref: L("ref"),
    AnnName: L("anotación"),
    AnnDot: L("anotación"),
    AnnNumber: L("anotación"),
    AnnString: L("anotación"),
    AnnBoolean: L("anotación"),
    LineComment: L("comentario"),
    BlockComment: L("comentario"),
    Paren: L("paréntesis", "(${expr})"),
    Binary: L("operación", "${left} ${rest.spaced}"),
    App: L(
      "llamada",
      "llamada a ${func} con ${args.length|argumento|argumentos}"
    ),
    Dot: L("acceso a campo", "${obj} punto ${prop}"),
    GetBang: L("acceso a referencia", "${obj} admiración ${prop}"),
    Bracket: L("índice", "${obj} en ${index}"),
    Extend: L(
      "extensión",
      "${obj} extendido con ${fields.length|campo|campos}"
    ),
    Update: L(
      "actualización",
      "${obj} actualizado con ${fields.length|campo|campos}"
    ),
    TupleGet: L("acceso a tupla", "${obj} parte ${index}"),
    Tuple: L("tupla", "tupla de ${items.length|elemento|elementos}"),
    Object: L("objeto", "objeto con ${fields.length|campo|campos}"),
    Field: L("campo", "${key}: ${value}"),
    RefField: L("campo ref", "${key}: ${value}"),
    MethodField: L(
      "método",
      "método ${name} con ${params.length|parámetro|parámetros}"
    ),
    Construct: L(
      "construcción",
      "${constructor} de ${items.length|elemento|elementos}"
    ),
    Inst: L("argumentos de tipo", "${func} con argumentos de tipo ${types}"),
    Lambda: L("lambda", "lambda con ${params.length|parámetro|parámetros}"),
    Method: L("método", "método con ${params.length|parámetro|parámetros}"),
    Fun: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}"
    ),
    UserBlock: L("bloque", "bloque"),
    Block: L("cuerpo", "${body.length|instrucción|instrucciones}"),
    Where: L("where", "bloque where"),
    Doc: L("documentación", "documentación: ${text.bare}"),
    ReturnAnn: L("tipo de retorno", "devuelve ${ann}"),
    Binding: L("enlace", "${name}[?ann:, de tipo ${ann}]"),
    TupleBinding: L("enlace de tupla", "enlace de tupla de ${parts}"),
    Let: L("definición", "definir ${binding} como ${value}"),
    Var: L("variable", "variable ${binding}"),
    Rec: L(
      "definición recursiva",
      "definir ${binding} recursivamente como ${value}"
    ),
    Assign: L("asignación", "asignar ${value} a ${target}"),
    Contract: L("contrato", "${name} tiene el tipo ${ann}"),
    TypeDef: L("definición de tipo", "tipo ${name} definido como ${value}"),
    NewType: L("tipo nuevo", "tipo nuevo ${name} como ${as}"),
    TyParams: L("parámetros de tipo", "parámetros de tipo ${names}"),
    If: L("si", "si ${test}"),
    ElseIf: L("si no, si", "si no, si ${test}"),
    Else: L("si no", "rama si no"),
    When: L("cuando", "cuando ${test}"),
    Ask: L("ask", "ask con ${branches.length|rama|ramas}"),
    AskBranch: L("rama", "${test}"),
    Otherwise: L("otherwise", "rama otherwise"),
    Cases: L("cases", "cases sobre ${value}"),
    CasesBranch: L("caso", "${name}"),
    CasesElse: L("caso si no", "rama si no"),
    For: L("for", "for ${iterator}"),
    ForBind: L("enlace de bucle", "${binding} desde ${source}"),
    Data: L("definición de datos", "datos ${name}"),
    Variant: L("variante", "variante ${name}"),
    With: L("with", "with con ${fields.length|miembro|miembros}"),
    Sharing: L("sharing", "sharing con ${fields.length|miembro|miembros}"),
    Include: L("include", "incluir ${source}"),
    Import: L("importación", "importar ${source} como ${name}"),
    ImportFrom: L(
      "importación de nombres",
      "importar ${names.length|nombre|nombres} de ${source}"
    ),
    Table: L(
      "tabla",
      "tabla con ${columns.length|columna|columnas} y ${rows.length|fila|filas}"
    ),
    TableHeader: L("columna", "${name}[?ann:, de tipo ${ann}]"),
    TableRow: L("fila", "fila"),
    Check: L("bloque de pruebas", "bloque de pruebas"),
    Examples: L("bloque de ejemplos", "bloque de ejemplos"),
    Test: L("prueba", "probar que ${left} ${op} ${rest.spaced}"),
    Refine: L("dentro de", "dentro de ${by}"),
    Because: L("porque", "porque ${why}"),
    SpecName: L("nombre provisto"),
    SpecKind: L("clase de nombre"),
    Star: L("todo"),
    ColumnName: L("nombre de columna"),
    Direction: L("dirección"),
    Use: L("use", "use ${name} ${source}"),
    ImportSpecial: L(
      "origen del módulo",
      "${source} de ${args.length|nombre de archivo|nombres de archivo}"
    ),
    IncludeFrom: L(
      "incluir de",
      "incluir ${specs.length|nombre|nombres} de ${source}"
    ),
    Provide: L("provide", "proveer ${what}"),
    ProvideBlock: L("bloque provide", "proveer ${specs.length|nombre|nombres}"),
    ProvideTypes: L("provide de tipos", "proveer los tipos ${what}"),
    Spec: L("nombre provisto", "${what} ${name}[?as: como ${as}]"),
    Hiding: L("nombres ocultos", "ocultando ${names.length|nombre|nombres}"),
    MultiLet: L("let", "let con ${binds.length|definición|definiciones}"),
    Letrec: L(
      "let recursivo",
      "let recursivo con ${binds.length|definición|definiciones}"
    ),
    TypeLet: L("let de tipos", "let de tipos con ${binds.length|tipo|tipos}"),
    TypeBind: L("tipo local", "tipo ${name}"),
    Spy: L("spy", "espiar ${fields.length|valor|valores}"),
    SpyMessage: L("mensaje", "mensaje ${text}"),
    SpyField: L("valor espiado", "${key}: ${value}"),
    TableSelect: L(
      "selección",
      "seleccionar ${columns.length|columna|columnas} de ${source}"
    ),
    TableExtract: L("extracción", "extraer ${columns} de ${source}"),
    TableSieve: L("filtro", "filtrar ${source}"),
    TableOrder: L("orden", "ordenar ${source}"),
    ColumnOrder: L("orden de columna", "${name} ${direction}"),
    TableTransform: L("transformación", "transformar ${source}"),
    TableExtend: L("extensión de tabla", "extender ${source}"),
    ExtendField: L(
      "columna nueva",
      "${key}[?ann:, de tipo ${ann}]: ${value}[?of: de ${of}]"
    ),
    LoadTable: L(
      "cargar tabla",
      "cargar una tabla con ${columns.length|columna|columnas}"
    ),
    LoadSource: L("origen", "origen ${value}"),
    Sanitize: L("limpieza", "limpiar ${name}"),
    Reactor: L("reactor", "reactor con ${fields.length|parte|partes}"),
    AnnApp: L("aplicación de tipo", "${base} de ${args}"),
    AnnArrow: L("tipo de función", "tipo de función de ${types}"),
    AnnRecord: L(
      "tipo registro",
      "tipo registro con ${fields.length|campo|campos}"
    ),
    AnnField: L("tipo de campo", "campo ${key} de tipo ${ann}"),
    AnnTuple: L("tipo tupla", "tipo tupla de ${types}"),
    AnnPred: L("tipo con refinamiento", "${base} refinado por ${pred}"),
  },
  words: spanishTableWords,
};
