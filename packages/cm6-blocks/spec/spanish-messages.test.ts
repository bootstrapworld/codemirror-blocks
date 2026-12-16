// The editor's announcements in Spanish (feedback/locales/es.ts). What a whole editor says in Spanish is in spanish-editor.test.ts.
import { spanishMessages } from "../src/feedback/locales/es";
import { englishMessages, type Messages } from "../src/feedback/messages";

const es = spanishMessages as Messages;

test("every sentence of the editor has a Spanish one", () => {
  const missing = Object.keys(englishMessages).filter((k) => !(k in es));
  expect(missing).toEqual([]);
});

test("the sentences keep the words of the program, in Spanish order", () => {
  expect([
    es.editing("x"),
    es.editingComment("hola"),
    es.inserted("x"),
    es.changed("x"),
    es.deleted("x"),
    es.cut("x"),
    es.copied("x"),
    es.collapsed("x"),
    es.position(3, 5),
    es.searchingBy("número", "1 de 2"),
    es.searchingFor("a", "1 de 2"),
    es.atLevel("llamada", 2),
    es.summary("2 llamadas"),
    es.count(3, "cadena"),
  ]).toEqual([
    "editando x.  Use Enter para guardar, y Alt-Q para cancelar",
    "editando el comentario: hola.  Use Enter para guardar, y Alt-Q para cancelar",
    "se insertó x",
    "se cambió a x",
    "se borró x",
    "se cortó x",
    "se copió x",
    "se contrajo x",
    "3 de 5",
    "Buscando por número, 1 de 2",
    "Buscando el texto 'a', 1 de 2",
    "llamada, en el nivel 2",
    "En el nivel superior, este programa contiene 2 llamadas.",
    "3 cadena",
  ]);
});

test("a refused paste, and undo and redo with or without something to say", () => {
  expect(es.cannotPaste(true, false)).toBe(
    "No se puede pegar sobre este nodo."
  );
  expect(es.cannotPaste(false, true)).toBe(
    "No se puede pegar antes de este nodo."
  );
  expect(es.cannotPaste(false, false)).toBe(
    "No se puede pegar después de este nodo."
  );
  expect([es.undid("x"), es.undid(), es.redid("x"), es.redid()]).toEqual([
    "DESHECHO: x",
    "DESHECHO",
    "REHECHO: x",
    "REHECHO",
  ]);
});

test("a list joins with commas and one y", () => {
  expect(es.list(["a"])).toBe("a");
  expect(es.list(["a", "b"])).toBe("a y b");
  expect(es.list(["a", "b", "c"])).toBe("a, b y c");
});
