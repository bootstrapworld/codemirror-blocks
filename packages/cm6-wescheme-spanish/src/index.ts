/**
 * WeScheme, said in Spanish: the reader, the blocks and the templates of `@bootstrapworld/cm6-wescheme`, with the table's words
 * (what a block is called, what a screen reader says of it, and the explanation of an error) in Spanish. The editor's own
 * messages (what it says of an edit, the program summary, the dialogs) are the editor's, not a table's.
 */
import {
  lezerLanguage,
  localized,
  withLocales,
  type BlockTable,
  type Locale,
  type Messages,
} from "@bootstrapworld/cm6-blocks";
import {
  explainWescheme,
  weschemeParser,
  weschemeTable,
} from "@bootstrapworld/cm6-wescheme";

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
for (const name of Object.keys(weschemeTable.nodes)) {
  const w = WORDS[name];
  if (w) nodes[name] = { label: w.label, describe: w.describe };
}

/** "line 9, column 17" */
const AT = /line (\d+), column (\d+)/g;
const place = (s: string) => s.replace(AT, "la línea $1, columna $2");

/** the Spanish of one of the WeScheme reader's sentences, or of the Scheme mode's wording of an unbalanced bracket */
export function explainWeschemeEs(
  text: string,
  from?: number,
  to?: number
): string | undefined {
  const m = explainWescheme(text, from, to);
  if (m === undefined) return m;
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

/** what the editor says, in Spanish: the sentences with words of the program in them, and the fixed ones */
export const spanishMessages: Partial<Messages> = {
  and: " y ",
  editing: (what) =>
    `editando ${what}.  Use Enter para guardar, y Alt-Q para cancelar`,
  editingComment: (words) =>
    `editando el comentario: ${words}.  Use Enter para guardar, y Alt-Q para cancelar`,
  inserted: (what) => `se insertó ${what}`,
  changed: (what) => `se cambió a ${what}`,
  deleted: (what) => `se borró ${what}`,
  cut: (what) => `se cortó ${what}`,
  copied: (what) => `se copió ${what}`,
  collapsed: (what) => `se contrajo ${what}`,
  cannotPaste: (over, before) =>
    over
      ? "No se puede pegar sobre este nodo."
      : `No se puede pegar ${before ? "antes de" : "después de"} este nodo.`,
  undid: (what) => (what ? `DESHECHO: ${what}` : "DESHECHO"),
  redid: (what) => (what ? `REHECHO: ${what}` : "REHECHO"),
  position: (n, count) => `${n} de ${count}`,
  searchingBy: (type, position) => `Buscando por ${type}, ${position}`,
  searchingFor: (text, position) => `Buscando el texto '${text}', ${position}`,
  atLevel: (what, level) => `${what}, en el nivel ${level}`,
  inside: ", dentro de ",
  noChildren: "sin hijos",
  summary: (contents) =>
    `En el nivel superior, este programa contiene ${contents}.`,
  nothing: "nada",
  count: (n, label) => `${n} ${label}`,
  list: (parts) =>
    parts.length > 2
      ? parts.slice(0, -1).join(", ") + " y " + parts[parts.length - 1]
      : parts.join(" y "),
  phrases: {
    "adding a comment.  Use Enter to save, and Alt-Q to cancel":
      "agregando un comentario.  Use Enter para guardar, y Alt-Q para cancelar",
    "inserting.  Use Enter to save, and Alt-Q to cancel":
      "insertando.  Use Enter para guardar, y Alt-Q para cancelar",
    "Nothing selected": "No hay nada seleccionado",
    "Moved up": "Movido hacia arriba",
    "Moved down": "Movido hacia abajo",
    "Cannot move there": "No se puede mover allí",
    "Fix the parse errors first": "Primero corrija los errores de sintaxis",
    "That would leave text that does not parse":
      "Eso dejaría texto que no se puede interpretar",
    "Select a node first: Alt-= selects the node at the caret":
      "Primero seleccione un nodo: Alt-= selecciona el nodo en el cursor",
    "This node cannot be moved": "Este nodo no se puede mover",
    "Select siblings of one list to move them":
      "Seleccione hermanos de una misma lista para moverlos",
    "Select siblings that are next to each other to move them":
      "Seleccione hermanos que estén uno junto al otro para moverlos",
    "Cannot move: this node has no siblings in its list":
      "No se puede mover: este nodo no tiene hermanos en su lista",
    "Cannot move: the two are not separated":
      "No se puede mover: los dos no están separados",
    "Cannot move: a comment line belongs to its block; select the whole block to move it":
      "No se puede mover: una línea de comentario pertenece a su bloque; seleccione el bloque completo para moverlo",
    "Cannot move: an operator stays between its operands":
      "No se puede mover: un operador se queda entre sus operandos",
    "Cannot move: a string is not closed":
      "No se puede mover: una cadena no está cerrada",
    "Cannot move: a comment is in the way":
      "No se puede mover: hay un comentario en el camino",
    "No parent block to select": "No hay un bloque padre que seleccionar",
    "Nothing to collapse here": "No hay nada que contraer aquí",
    "Nothing to shrink back to": "No hay a qué volver",
    "The siblings are selected already": "Los hermanos ya están seleccionados",
    "No siblings: this node is the only one here":
      "Sin hermanos: este nodo es el único aquí",
    "No siblings inside these brackets: this node is the only one here":
      "Sin hermanos dentro de estos paréntesis: este nodo es el único aquí",
    "Already collapsed": "Ya está contraído",
    "The block around this one is collapsed already":
      "El bloque que rodea a este ya está contraído",
    "Nothing to expand: this block is not collapsed":
      "Nada que expandir: este bloque no está contraído",
    "The selection is not made of siblings":
      "La selección no está hecha de hermanos",
    "This node already has a selected ancestor":
      "Este nodo ya tiene un ancestro seleccionado",
    "No search settings have been selected":
      "No se ha elegido ninguna opción de búsqueda",
    "No match found": "No se encontró ninguna coincidencia",
    "No search types available": "No hay tipos de búsqueda disponibles",
    "Searching for next match. Use PageUp and PageDown to search forwards and backwards":
      "Buscando la siguiente coincidencia. Use RePág y AvPág para buscar hacia atrás y hacia delante",
    "Report sent": "Informe enviado",
    "Use enter to edit": "Use Enter para editar",
    "Block Mode Enabled": "Modo de bloques activado",
    "Structured Mode Enabled": "Modo estructurado activado",
    "Text Mode Enabled": "Modo de texto activado",
  },
};

/** WeScheme's words in Spanish, as a locale to add to the table of WeScheme: `withLocales(weschemeTable, { es: spanish })` */
export const spanish: Locale = {
  name: "Español",
  nodes,
  messages: spanishMessages,
  words: {
    and: " y ",
    unparsed: "texto sin interpretar",
    leaf: (value, label) => `${value}, ${label}`,
    compound: (label, parts) => `${label} con ${parts}`,
  },
  explain: explainWeschemeEs,
};

/** WeScheme with Spanish added (`es`), the base words (English) still there; starts in English unless the editor's `locale` says `es` */
export const weschemeLocalizedTable: BlockTable = withLocales(weschemeTable, {
  es: spanish,
});

/** the old way: WeScheme that starts in Spanish (the same table, `defaultLocale: "es"`; English is still `en`) */
export const weschemeSpanishTable: BlockTable = withLocales(
  weschemeTable,
  { es: spanish },
  "es"
);

export { weschemeParser as weschemeSpanishParser };
export const weschemeSpanish6 = lezerLanguage(
  weschemeParser as never,
  localized(weschemeSpanishTable)
);
