/**
 * Scheme's blocks in Spanish: what each block is called and what a screen reader says of it, as a `Locale` of the Scheme table, code `es`.
 * A named export of its own, so a bundle that does not import it does not carry it: `withLocales(schemeTable, { es: schemeEs })`.
 * (The editor's own words are `spanishEditor`; parse errors stay in English here.)
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";

export const schemeEs: Locale = {
  name: "Español",
  nodes: {
    Blank: { label: "espacio en blanco" },
    Symbol: { label: "símbolo" },
    Define: { label: "símbolo" },
    CatchHead: { label: "símbolo" },
    Number: { label: "número" },
    String: { label: "cadena" },
    Boolean: { label: "booleano" },
    Char: { label: "carácter" },
    QuoteForm: { label: "cita", describe: "cita de ${datum}" },
    QuasiquoteForm: { label: "cuasicita", describe: "cuasicita de ${datum}" },
    UnquoteForm: { label: "descita", describe: "descita de ${datum}" },
    Vector: {
      label: "vector",
      describe: "vector con ${elements.length|elemento|elementos}",
    },
    LineComment: { label: "comentario" },
    BlockComment: { label: "comentario" },
    ParenList: {
      label: "llamada",
      describe: "una expresión ${func} con ${args.length|entrada|entradas}",
    },
    TaggedParenList: {
      label: "llamada",
      describe: "una expresión ${func} con ${args.length|entrada|entradas}",
    },
    BracketList: {
      label: "llamada",
      describe: "una expresión ${func} con ${args.length|entrada|entradas}",
    },
    DefineForm: {
      label: "definición de valor",
      describe: "${name}: definición de valor",
    },
    DefineFunctionForm: {
      label: "definición de función",
      describe: "${name}: definición de función con ${params.describe}",
    },
    DefineHeader: { label: "encabezado" },
    DefineParams: {
      label: "argumentos",
      describe: "${items.length|argumento|argumentos}: ${items.and}",
    },
    LambdaForm: {
      label: "función",
      describe: "función de ${params} que devuelve ${body}",
    },
    IfForm: {
      label: "si",
      describe: "si ${test}, entonces ${then}, si no ${else}",
    },
    CondForm: {
      label: "cond",
      describe: "cond con ${clauses.length|cláusula|cláusulas}",
    },
    ClauseForm: { label: "cláusula", describe: "cláusula cuando ${test}" },
    BarSymbol: { label: "símbolo" },
    Keyword: { label: "palabra clave" },
    LangLine: { label: "lenguaje" },
    UnquoteSplicingForm: {
      label: "descita con empalme",
      describe: "descita con empalme de ${datum}",
    },
    SyntaxQuoteForm: {
      label: "cita de sintaxis",
      describe: "cita de sintaxis de ${datum}",
    },
    QuasiSyntaxForm: {
      label: "cuasicita de sintaxis",
      describe: "cuasicita de sintaxis de ${datum}",
    },
    UnsyntaxForm: {
      label: "descita de sintaxis",
      describe: "descita de sintaxis de ${datum}",
    },
    UnsyntaxSplicingForm: {
      label: "descita de sintaxis con empalme",
      describe: "descita de sintaxis con empalme de ${datum}",
    },
    Dotted: { label: "resto", describe: "resto ${datum}" },
    ByteVector: {
      label: "vector de bytes",
      describe: "vector de bytes con ${elements.length|elemento|elementos}",
    },
    CommentedDatum: { label: "comentario" },
    BraceList: {
      label: "llamada",
      describe: "una expresión ${func} con ${args.length|entrada|entradas}",
    },
  },
  words: {
    and: " y ",
    unparsed: "texto sin interpretar",
    leaf: (value, label) => `${value}, ${label}`,
    compound: (label, parts) => `${label} con ${parts}`,
  },
};
