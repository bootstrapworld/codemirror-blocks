/**
 * WeScheme said in Spanish: the table's words (what a block is called, what a screen reader says of it, and the explanation of a
 * reader error) as a `Locale` of the WeScheme table, code `es`. The editor's own words (announcements, the program summary, the
 * dialogs) are the editor's, `spanishEditor` in `@bootstrapworld/cm6-blocks`.
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";

/** each node type's label and what is said of it ("describe" keeps the English table's slots) */
const WORDS: Record<string, { label: string; describe?: string }> = {
  Blank: { label: "espacio en blanco" },
  Symbol: { label: "símbolo" },
  Number: { label: "número" },
  String: { label: "cadena" },
  Boolean: { label: "booleano" },
  Char: { label: "carácter" },
  Quote: { label: "cita", describe: "cita de ${datum}" },
  Quasiquote: { label: "cuasicita", describe: "cuasicita de ${datum}" },
  Unquote: { label: "descita", describe: "descita de ${datum}" },
  UnquoteSplicing: {
    label: "descita con empalme",
    describe: "descita con empalme de ${datum}",
  },
  Vector: {
    label: "vector",
    describe: "vector con ${elements.length|elemento|elementos}",
  },
  LineComment: { label: "comentario" },
  BlockComment: { label: "comentario" },
  DatumComment: { label: "comentario" },
  ParenList: {
    label: "llamada",
    describe: "una expresión ${func} con ${args.length|entrada|entradas}",
  },
  DefineValue: {
    label: "definición de valor",
    describe: "${name}: definición de valor",
  },
  DefineFunction: {
    label: "definición de función",
    describe: "${name}: definición de función con ${params.describe}",
  },
  DefineHeader: { label: "encabezado" },
  DefineParams: {
    label: "argumentos",
    describe: "${items.length|argumento|argumentos}: ${items.and}",
  },
  DefineStruct: {
    label: "definición de estructura",
    describe: "${name}: definición de estructura con ${fields.describe}",
  },
  DefineValues: {
    label: "definición de valores múltiples",
    describe: "definir ${names.describe} a partir de ${value}",
  },
  ParamList: {
    label: "argumentos",
    describe: "${items.length|argumento|argumentos}: ${items.and}",
  },
  Lambda: {
    label: "función",
    describe: "función de ${params} que devuelve ${body}",
  },
  LambdaGreek: {
    label: "función",
    describe: "función de ${params} que devuelve ${body}",
  },
  Let: { label: "let", describe: "let con ${bindings}, en ${body}" },
  LetStar: {
    label: "let estrella",
    describe: "let estrella con ${bindings}, en ${body}",
  },
  Letrec: { label: "letrec", describe: "letrec con ${bindings}, en ${body}" },
  BindingList: {
    label: "enlaces",
    describe: "${items.length|enlace|enlaces}",
  },
  Binding: { label: "enlace", describe: "${name} enlazado a ${value}" },
  Local: {
    label: "local",
    describe: "definiciones locales ${defs}, en ${body}",
  },
  DefList: {
    label: "definiciones",
    describe: "${items.length|definición|definiciones}",
  },
  Cond: {
    label: "cond",
    describe: "cond con ${clauses.length|cláusula|cláusulas}",
  },
  Clause: { label: "cláusula", describe: "cláusula cuando ${test}" },
  Case: {
    label: "case",
    describe: "case sobre ${expr} con ${clauses.length|cláusula|cláusulas}",
  },
  CaseClause: { label: "cláusula", describe: "cláusula para ${datums}" },
  DatumList: {
    label: "opciones",
    describe: "${items.length|opción|opciones}",
  },
  If: {
    label: "si",
    describe: "si ${test}, entonces ${then}, si no ${else}",
  },
  Begin: {
    label: "secuencia",
    describe: "secuencia de ${body.length|expresión|expresiones}",
  },
  And: { label: "y", describe: "y de ${args.length|entrada|entradas}" },
  Or: { label: "o", describe: "o de ${args.length|entrada|entradas}" },
  When: { label: "cuando", describe: "cuando ${test}" },
  Unless: { label: "a menos que", describe: "a menos que ${test}" },
  Require: { label: "requerir", describe: "requerir ${items}" },
  Provide: { label: "proveer", describe: "proveer ${items}" },
};

/** the rows' words: only the ones the table says in Spanish */
const nodes: Record<string, { label: string; describe?: string }> = {};
for (const [name, w] of Object.entries(WORDS))
  nodes[name] = { label: w.label, describe: w.describe };

/** "line 9, column 17" */
const AT = /line (\d+), column (\d+)/g;
const place = (s: string) => s.replace(AT, "la línea $1, columna $2");

/** the Spanish of one of the WeScheme reader's sentences, or of the Scheme mode's wording of an unbalanced bracket (the sentence itself when it has none) */
export function translateError(m: string): string {
  let r: RegExpMatchArray | null;
  if (
    (r = m.match(/^read: expected a (\S+) to close (\S+) but found a (\S+)$/))
  )
    return `lectura: se esperaba un ${r[1]} para cerrar ${r[2]}, pero se encontró un ${r[3]}`;
  if ((r = m.match(/^read: expected a (\S+) to close (\S+)$/)))
    return `lectura: se esperaba un ${r[1]} para cerrar ${r[2]}`;
  if ((r = m.match(/^read: unexpected `(.+)'$/)))
    return `lectura: ${r[1]} inesperado`;
  if (m === "read: expected a closing '|'")
    return "lectura: se esperaba un '|' de cierre";
  if (m === `read: expected a closing '"'`)
    return `lectura: se esperaba una comilla de cierre '"'`;
  if ((r = m.match(/^read: unknown escape sequence (\\.) in string$/)))
    return `lectura: secuencia de escape desconocida ${r[1]} en la cadena`;
  if ((r = m.match(/^read: no hex digit following (\\.) in string$/)))
    return `lectura: falta un dígito hexadecimal después de ${r[1]} en la cadena`;
  if (m === "read: Unexpected EOF when reading a multiline comment")
    return "lectura: fin de archivo inesperado al leer un comentario de varias líneas";
  if (
    m === "read: expected a commented-out element for `#;' (found end-of-file)"
  )
    return "lectura: se esperaba un elemento comentado para `#;' (se encontró el fin del archivo)";
  if (
    (r = m.match(
      /^read: expected an element for (quoting|quasiquoting|unquoting) (.+) \(found end-of-file\)$/
    ))
  ) {
    const how =
      r[1] === "quoting"
        ? "citar"
        : r[1] === "quasiquoting"
          ? "cuasicitar"
          : "descitar";
    return `lectura: se esperaba un elemento para ${how} ${r[2]} (se encontró el fin del archivo)`;
  }
  // the Scheme mode's wording (a bracket that is not closed or not opened, a comment or string left open)
  if ((r = m.match(/^Missing "\|#" to close the comment at (.+)$/)))
    return `Falta "|#" para cerrar el comentario en ${place(r[1])}`;
  if ((r = m.match(/^Missing the closing quote of the string at (.+)$/)))
    return `Falta la comilla de cierre de la cadena en ${place(r[1])}`;
  if ((r = m.match(/^Unexpected "(.)" at (.+): no bracket is open$/)))
    return `"${r[1]}" inesperado en ${place(r[2])}: no hay ningún paréntesis abierto`;
  if (
    (r = m.match(
      /^Unexpected "(.)" at (.+): "(.)" is needed to close the "(.)" at (.+)$/
    ))
  )
    return `"${r[1]}" inesperado en ${place(r[2])}: se necesita "${r[3]}" para cerrar el "${r[4]}" en ${place(r[5])}`;
  if ((r = m.match(/^Missing "(.)" to close the "(.)" at (.+)$/)))
    return `Falta "${r[1]}" para cerrar el "${r[2]}" en ${place(r[3])}`;
  return m;
}

/** WeScheme's words in Spanish; the table adds the explain rule (`translateError` of the English one) */
export const spanishWords: Omit<Locale, "explain"> = {
  name: "Español",
  nodes,
  words: {
    and: " y ",
    unparsed: "texto sin interpretar",
    leaf: (value, label) => `${value}, ${label}`,
    compound: (label, parts) => `${label} con ${parts}`,
  },
};
