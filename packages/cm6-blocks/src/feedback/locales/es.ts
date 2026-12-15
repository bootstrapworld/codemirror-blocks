/**
 * The editor's own words in Spanish, for any programming language: what it announces to a screen reader ("se cambió a 9", "DESHECHO: ...",
 * "Movido hacia arriba"), the program summary, and the refusals. A named export of its own, so a bundle that does not import it does not carry it: `editorLocales: { es: spanishEditor }`. A language's blocks and error wording are its own locale (`cmb6-wescheme`'s `es`, ...).
 */
import type { EditorLocale, Messages } from "../messages";

/** the sentences with words of the program in them, and the fixed ones */
export const spanishMessages: Partial<Messages> = {
  and: " y ",
  editing: (what) =>
    `editando ${what}.  Use Enter para guardar, y Alt-Q para cancelar`,
  noComments: "este lenguaje no tiene comentarios",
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
    "Cannot move: statements would change which part they belong to":
      "No se puede mover: las instrucciones cambiarían de parte",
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

export const spanishEditor: EditorLocale = {
  name: "Español",
  messages: spanishMessages,
};
