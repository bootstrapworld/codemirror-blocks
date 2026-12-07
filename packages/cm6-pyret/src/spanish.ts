/**
 * Pyret's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Pyret table, code `es`:
 * `withLocales(pyretTable, { es: pyretEs })`. Parse errors stay in English.
 */
import { spanishTableWords, type Locale } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });

export const pyretEs: Locale = {
  name: "Español",
  nodes: {
    Name: L("nombre"),
    Prop: L("propiedad"),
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
