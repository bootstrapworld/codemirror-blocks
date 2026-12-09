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
    LineComment: L("comentario"),
    BlockComment: L("comentario"),
    Paren: L("paréntesis", "(${expr})"),
    Binary: L("operación", "${left} ${rest}"),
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
    MethodField: L("método"),
    Construct: L(
      "construcción",
      "${constructor} de ${items.length|elemento|elementos}"
    ),
    Inst: L("argumentos de tipo"),
    Lambda: L("lambda", "lambda con ${params.length|parámetro|parámetros}"),
    Method: L("método"),
    Fun: L(
      "función",
      "función ${name} con ${params.length|parámetro|parámetros}"
    ),
    UserBlock: L("bloque", "bloque"),
    Block: L("cuerpo", "${body.length|instrucción|instrucciones}"),
    Where: L("where", "bloque where"),
    Doc: L("documentación", "documentación: ${text.bare}"),
    ReturnAnn: L("tipo de retorno"),
    Binding: L("enlace", "${name}[?ann:, de tipo ${ann}]"),
    TupleBinding: L("enlace de tupla"),
    Let: L("definición", "definir ${binding} como ${value}"),
    Var: L("variable", "variable ${binding}"),
    Rec: L("definición recursiva"),
    Assign: L("asignación", "asignar ${value} a ${target}"),
    Contract: L("contrato", "${name} tiene el tipo ${ann}"),
    TypeDef: L("definición de tipo"),
    NewType: L("tipo nuevo"),
    TyParams: L("parámetros de tipo"),
    If: L("si", "si ${test}"),
    ElseIf: L("si no, si", "si no, si ${test}"),
    Else: L("si no", "rama si no"),
    When: L("cuando", "cuando ${test}"),
    Ask: L("ask"),
    AskBranch: L("rama", "${test}"),
    Otherwise: L("otherwise", "rama otherwise"),
    Cases: L("cases", "cases sobre ${value}"),
    CasesBranch: L("caso", "${name}"),
    CasesElse: L("caso si no", "rama si no"),
    For: L("for", "for ${iterator}"),
    ForBind: L("enlace de bucle", "${binding} desde ${source}"),
    Data: L("definición de datos", "datos ${name}"),
    Variant: L("variante", "variante ${name}"),
    With: L("with"),
    Sharing: L("sharing"),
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
    TableRow: L("fila"),
    Check: L("bloque de pruebas", "bloque de pruebas"),
    Examples: L("bloque de ejemplos", "bloque de ejemplos"),
    Test: L("prueba", "probar que ${left} ${op} ${rest}"),
    Refine: L("dentro de"),
    Because: L("porque"),
    AnnApp: L("aplicación de tipo", "${base} de ${args}"),
    AnnArrow: L("tipo de función"),
    AnnRecord: L("tipo registro"),
    AnnField: L("tipo de campo"),
    AnnTuple: L("tipo tupla"),
    AnnPred: L("tipo con refinamiento"),
  },
  words: spanishTableWords,
};
