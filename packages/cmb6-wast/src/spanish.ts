/**
 * The blocks of WebAssembly text in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the table,
 * code `es`: `withLocales(wastTable, { es: wastEs })`. The names of instructions are not translated.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";

const NAMED = "[?name: ${name}]";
const TYPED = "[?signature:, ${signature.and}]";
const LINKED = "[?links:, ${links.and}]";
const BODY = "${body.length|instrucción|instrucciones}";
const named = (label: string) =>
  L(label, `${label}${NAMED}${LINKED}, \${parts.spaced}`);
const parts = (label: string) => L(label, `${label} \${parts.spaced}`);
const typed = (label: string) => L(label, `${label}${NAMED} \${types.spaced}`);
const structured = (label: string) =>
  L(label, `${label}${NAMED}${TYPED}: ${BODY}`);
const part = (label: string) => L(label, `${label}${NAMED}: ${BODY}`);
const instruction = L("instrucción", "${func}[?args: ${args.spaced}]");

export const wastEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    ...rows(["Identifier", "Name"], L("nombre")),
    Setting: L("ajuste"),
    ...rows(["Keyword", "FormWord"], L("palabra")),
    Op: L("nombre de instrucción"),
    ...rows(["Type", "NumberType"], L("tipo")),
    ...rows(["LineComment", "BlockComment"], L("comentario")),

    ModuleForm: L("módulo", `módulo${NAMED} con \${body.length|parte|partes}`),
    FuncForm: L(
      "función",
      `función${NAMED}${LINKED}${TYPED}[?locals:, \${locals.and}][?body:: ${BODY}]`
    ),
    ParamForm: typed("parámetro"),
    ResultForm: L("resultado", "resultado ${types.spaced}"),
    LocalForm: typed("variable local"),
    ImportForm: L(
      "importar",
      "importar ${field} de ${module}[?what:: ${what}]"
    ),
    ExportForm: L("exportar", "exportar como ${field}[?what:: ${what}]"),
    TypeForm: L("tipo", `tipo${NAMED}[?parts:: \${parts.and}]`),
    GlobalForm: L(
      "variable global",
      `variable global${NAMED}${LINKED}, \${type}[?value:, con valor \${value.spaced}]`
    ),
    MemoryForm: named("memoria"),
    TableForm: named("tabla"),
    ElemForm: named("elementos de tabla"),
    DataForm: named("datos"),
    TagForm: named("etiqueta"),
    StartForm: L("inicio", "empezar con ${func}"),

    MutForm: L("mutable", "${type} mutable"),
    RefForm: parts("referencia"),
    ArrayForm: parts("arreglo"),
    SubForm: parts("subtipo"),
    StructForm: L("estructura", "estructura con ${fields.length|campo|campos}"),
    FieldForm: typed("campo"),
    RecForm: L(
      "tipos recursivos",
      "tipos recursivos: ${fields.length|tipo|tipos}"
    ),

    Instruction: instruction,
    Folded: instruction,
    ...rows(["Block", "BlockForm"], structured("bloque")),
    ...rows(["Loop", "LoopForm"], structured("bucle")),
    ...rows(["TryTable", "TryTableForm"], structured("intentar")),
    If: L("si", `si${NAMED}${TYPED}: ${BODY}[?else:, \${else.describe}]`),
    IfForm: L(
      "si",
      `si${NAMED}${TYPED}[?test:, cuando \${test.and}][?then:, \${then.describe}][?else:, \${else.describe}]`
    ),
    ThenForm: part("entonces"),
    ...rows(["Else", "ElseForm"], part("si no")),
    Try: L(
      "intentar",
      `intentar${NAMED}${TYPED}: ${BODY}[?handlers:, \${handlers.length|manejador|manejadores}]`
    ),
    Catch: part("capturar"),
    CatchAll: part("capturar todo"),
    DoForm: part("hacer"),
    CatchForm: L("capturar", `capturar${NAMED}[?body: \${body.spaced}]`),
    Form: L("lista", "${word}[?parts: con ${parts.length|parte|partes}]"),
  },
  words: spanishTableWords,
};
