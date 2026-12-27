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
  editingComment: (words, at) =>
    at
      ? `editando el comentario ${at.n} de ${at.count}: ${words}.  Use Enter para guardar, Alt-Q para cancelar, y Shift-Ctrl-] para ir al siguiente comentario`
      : `editando el comentario: ${words}.  Use Enter para guardar, y Alt-Q para cancelar`,
  withComment: (what, words) => `${what}, con el comentario: ${words}`,
  withComments: (what, words) =>
    `${what}, con ${words.length} comentarios: ${words.join("; ")}`,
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
    "That would leave part of the program in no block":
      "Eso dejaría parte del programa fuera de los bloques",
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
    "Cannot delete: an operator stays between its operands":
      "No se puede borrar: un operador se queda entre sus operandos",
    "Cannot delete: this name says how the rest of its element is read; edit it, or delete the whole element":
      "No se puede borrar: este nombre dice cómo se lee el resto de su elemento; edítelo, o borre el elemento entero",
    "Cannot move: this name says how the rest of its element is read":
      "No se puede mover: este nombre dice cómo se lee el resto de su elemento",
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
    program: "programa",
    "Switch to text mode": "Cambiar al modo de texto",
    "Switch to blocks mode": "Cambiar al modo de bloques",
    "Switch to structured mode": "Cambiar al modo estructurado",
    "Could not convert to Blocks": "No se pudo convertir a bloques",
    Close: "Cerrar",
    "Keyboard Shortcuts": "Atajos de teclado",
    "Block and structured mode": "Modos de bloques y estructurado",
    "Search Settings": "Opciones de búsqueda",
    "What should": "¿Qué deben buscar",
    and: "y",
    "search for?": "?",
    "Search by string": "Buscar por texto",
    "Search by block": "Buscar por bloque",
    "Search String": "Texto a buscar",
    "Ignore case": "Ignorar mayúsculas",
    "Exact match": "Coincidencia exacta",
    Regex: "Expresión regular",
    "Block type": "Tipo de bloque",
    "Left and Right change the kind of search; Enter closes and finds the next match, Escape closes.":
      "Izquierda y Derecha cambian el tipo de búsqueda; Enter cierra y busca la siguiente coincidencia, Escape cierra.",
    "Something went wrong": "Algo salió mal",
    "Report this problem": "Informar de este problema",
    "The report": "El informe",
    Copy: "Copiar",
    Copied: "Copiado",
    "Select the text and copy it": "Seleccione el texto y cópielo",
    Send: "Enviar",
    "The report was not sent": "El informe no se envió",
    "Open a GitHub issue": "Abrir una incidencia en GitHub",
    "The issue page is open; the full report is on your clipboard":
      "La página de la incidencia está abierta; el informe completo está en el portapapeles",
    "The issue page is open: read it and submit it there":
      "La página de la incidencia está abierta: léala y envíela allí",
    "Clear the selection": "Quitar la selección",
    "Edit the comment of the block (again: its next comment)":
      "Editar el comentario del bloque (otra vez: el siguiente)",
    "Show this list of keys": "Mostrar esta lista de teclas",
    "Move the focus to the toolbar (Tab there comes back)":
      "Llevar el foco a la barra de herramientas (Tab allí regresa)",
    "Collapse the current top-level block and what is in it":
      "Contraer el bloque de nivel superior actual y su contenido",
    "Expand the current top-level block and what is in it":
      "Expandir el bloque de nivel superior actual y su contenido",
    "Collapse all blocks": "Contraer todos los bloques",
    "Expand all blocks": "Expandir todos los bloques",
    "Collapse the current block (it stays focused)":
      "Contraer el bloque actual (conserva el foco)",
    "Expand the current block": "Expandir el bloque actual",
    "Go to the next match of the search": "Ir a la siguiente coincidencia",
    "Go to the previous match of the search": "Ir a la coincidencia anterior",
    "Search: use the previous kind of search (a block type, or the last text)":
      "Búsqueda: usar el tipo anterior (un tipo de bloque o el último texto)",
    "Search: use the next kind of search (a block type, or the last text)":
      "Búsqueda: usar el tipo siguiente (un tipo de bloque o el último texto)",
    "Open the search settings (Enter closes them and finds the first match)":
      "Abrir las opciones de búsqueda (Enter las cierra y busca la primera coincidencia)",
    Undo: "Deshacer",
    Redo: "Rehacer",
    "Edit the whole block as text (Enter saves, Shift-Enter is a new line)":
      "Editar todo el bloque como texto (Enter guarda, Shift-Enter es una línea nueva)",
    "Paste after the block (over a hole, or over the block when it is selected)":
      "Pegar después del bloque (sobre un hueco, o sobre el bloque si está seleccionado)",
    "Paste before the block": "Pegar antes del bloque",
    "Copy the selected blocks, or the block (with its comment)":
      "Copiar los bloques seleccionados, o el bloque (con su comentario)",
    "Cut the selected blocks (none selected: says so and beeps)":
      "Cortar los bloques seleccionados (si no hay ninguno, lo dice y suena)",
    "Move the selected blocks (or the focused one) up among their siblings":
      "Subir los bloques seleccionados (o el enfocado) entre sus hermanos",
    "Move the selected blocks (or the focused one) down among their siblings":
      "Bajar los bloques seleccionados (o el enfocado) entre sus hermanos",
    "Delete the selected blocks (nothing is deleted when none is selected)":
      "Borrar los bloques seleccionados (no se borra nada si no hay ninguno)",
    "Insert a new block before": "Insertar un bloque nuevo antes",
    "Insert a new block after": "Insertar un bloque nuevo después",
    "Jump to the top-level block": "Saltar al bloque de nivel superior",
    "Read the children": "Leer los hijos",
    "Select or unselect the block": "Seleccionar o deseleccionar el bloque",
    "Read the ancestors": "Leer los ancestros",
    "First block": "Primer bloque",
    "Last visible block": "Último bloque visible",
    "Next block": "Bloque siguiente",
    "Previous block": "Bloque anterior",
    "Expand, or go to the first child": "Expandir, o ir al primer hijo",
    "Collapse, or go to the parent": "Contraer, o ir al padre",
    "Select the parent block (grow the selection)":
      "Seleccionar el bloque padre (ampliar la selección)",
    "Go back to the selection before the last grow":
      "Volver a la selección anterior a la última ampliación",
    "Add the next sibling to the selection":
      "Añadir el hermano siguiente a la selección",
    "Add the previous sibling to the selection":
      "Añadir el hermano anterior a la selección",
    "Select all the siblings of the block":
      "Seleccionar todos los hermanos del bloque",
    "Edit a literal; collapse or expand another block":
      "Editar un literal; contraer o expandir otro bloque",
    "On a hole: type to fill it": "En un hueco: escriba para rellenarlo",
    "Next block / node in tree order (Down in block mode)":
      "Bloque / nodo siguiente en el orden del árbol (Abajo en modo de bloques)",
    "Previous block / node in tree order (Up in block mode)":
      "Bloque / nodo anterior en el orden del árbol (Arriba en modo de bloques)",
    "Into the first child": "Entrar en el primer hijo",
    "Out to the parent": "Salir al padre",
    "First block / node of the document": "Primer bloque / nodo del documento",
    "Last visible block / node of the document":
      "Último bloque / nodo visible del documento",
    "Select (or unselect) the block / the node at the caret":
      "Seleccionar (o deseleccionar) el bloque / el nodo en el cursor",
    "Select the parent (a caret first selects its node)":
      "Seleccionar el padre (con un cursor, primero selecciona su nodo)",
    "Select all the siblings": "Seleccionar todos los hermanos",
    "Add the next sibling to the selection (a caret first selects its node)":
      "Añadir el hermano siguiente a la selección (con un cursor, primero selecciona su nodo)",
    "Add the previous sibling to the selection (a caret first selects its node)":
      "Añadir el hermano anterior a la selección (con un cursor, primero selecciona su nodo)",
    "Move the selected block(s) / node(s), or the focused one, before the previous sibling (a Mac laptop: Fn-Option-Up)":
      "Mover los bloques / nodos seleccionados, o el enfocado, antes del hermano anterior (portátil Mac: Fn-Option-Arriba)",
    "Move the selected block(s) / node(s), or the focused one, after the next sibling (a Mac laptop: Fn-Option-Down)":
      "Mover los bloques / nodos seleccionados, o el enfocado, después del hermano siguiente (portátil Mac: Fn-Option-Abajo)",
  },
};

export const spanishEditor: EditorLocale = {
  name: "Español",
  messages: spanishMessages,
};
